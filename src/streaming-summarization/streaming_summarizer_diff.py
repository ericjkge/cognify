from typing import Optional, Dict, Any
import time
import logging

from transcript_buffer import TranscriptBuffer
from llm_handler import LLMHandler
from llm_handler_diff import LLMHandlerDiff

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class StreamingSummarizerDiff:
    """
    Enhanced streaming summarizer with diff-based update support.
    
    This class provides both traditional full-summary regeneration and
    efficient diff-based updates for streaming lecture summarization.
    """
    
    def __init__(self, 
                 model_path: str = "models/Qwen3-4B",
                 buffer_size: int = 5,
                 max_summary_words: Optional[int] = None,
                 device: Optional[str] = None,
                 use_diff_mode: bool = True):
        """
        Initialize the streaming summarizer with diff support.
        
        Args:
            model_path: Path to the pre-trained LLM
            buffer_size: Size of the sliding window transcript buffer
            max_summary_words: Maximum words in the summary (None for growing summaries)
            device: Device to run the model on
            use_diff_mode: Whether to use diff-based updates (more efficient)
        """
        self.buffer_size = buffer_size
        self.max_summary_words = max_summary_words
        self.use_diff_mode = use_diff_mode
        
        # Initialize components
        self.transcript_buffer = TranscriptBuffer(max_size=buffer_size)
        
        if use_diff_mode:
            self.llm_handler = LLMHandlerDiff(model_path=model_path, device=device)
            logger.info("Using diff-based LLM handler for efficient updates")
        else:
            self.llm_handler = LLMHandler(model_path=model_path, device=device)
            logger.info("Using traditional full-summary LLM handler")
        
        # State management
        self.current_summary = ""
        self.chunk_count = 0
        self.total_processing_time = 0.0
        self.total_llm_tokens_generated = 0
        self.diff_history = []  # Store diff commands for each update
        self.is_active = False
        
        logger.info(f"StreamingSummarizerDiff initialized with buffer size {buffer_size}, diff_mode={use_diff_mode}")
    
    def start(self) -> None:
        """Start the streaming summarization session."""
        self.is_active = True
        self.current_summary = ""
        self.chunk_count = 0
        self.total_processing_time = 0.0
        self.total_llm_tokens_generated = 0
        self.diff_history = []
        self.transcript_buffer.clear()
        logger.info("Streaming summarization session started")
    
    def stop(self) -> None:
        """Stop the streaming summarization session."""
        self.is_active = False
        logger.info("Streaming summarization session stopped")
    
    def process_chunk(self, transcript_chunk: str) -> Dict[str, Any]:
        """
        Process a new transcript chunk and update the summary.
        
        Args:
            transcript_chunk: New segment of the lecture transcript
            
        Returns:
            Dictionary containing the updated summary, diff commands (if applicable),
            and processing metadata
        """
        if not self.is_active:
            raise RuntimeError("Summarizer is not active. Call start() first.")
        
        start_time = time.time()
        
        # Add chunk to buffer
        self.transcript_buffer.add_chunk(transcript_chunk)
        self.chunk_count += 1
        
        # Generate updated summary
        try:
            if self.use_diff_mode:
                # Diff-based update
                updated_summary, diff_commands = self.llm_handler.update_summary_with_diff(
                    previous_summary=self.current_summary,
                    new_chunk=transcript_chunk
                )
                
                # Store diff history
                self.diff_history.append({
                    "chunk_number": self.chunk_count,
                    "diff_commands": diff_commands,
                    "timestamp": time.time()
                })
                
                # Estimate tokens generated (rough approximation)
                self.total_llm_tokens_generated += len(diff_commands.split())
                
            else:
                # Traditional full update
                updated_summary = self.llm_handler.update_summary(
                    previous_summary=self.current_summary,
                    new_chunk=transcript_chunk,
                    max_words=self.max_summary_words
                )
                diff_commands = None
                
                # Estimate tokens generated
                self.total_llm_tokens_generated += len(updated_summary.split())
            
            # Update state
            previous_summary = self.current_summary
            self.current_summary = updated_summary
            
        except Exception as e:
            logger.error(f"Failed to process chunk {self.chunk_count}: {e}")
            updated_summary = self.current_summary  # Keep previous summary on error
            diff_commands = None
        
        # Calculate processing time
        processing_time = time.time() - start_time
        self.total_processing_time += processing_time
        
        # Prepare result
        result = {
            "summary": self.current_summary,
            "chunk_number": self.chunk_count,
            "processing_time": processing_time,
            "buffer_size": self.transcript_buffer.size(),
            "total_chunks_processed": self.transcript_buffer.total_chunks_processed,
            "average_processing_time": self.total_processing_time / self.chunk_count,
            "is_buffer_full": self.transcript_buffer.is_full(),
            "chunk_added": transcript_chunk[:100] + "..." if len(transcript_chunk) > 100 else transcript_chunk,
            "mode": "diff" if self.use_diff_mode else "full",
            "summary_length_words": len(self.current_summary.split()),
            "total_tokens_generated": self.total_llm_tokens_generated
        }
        
        # Add diff commands if in diff mode
        if self.use_diff_mode and diff_commands:
            result["diff_commands"] = diff_commands
            result["diff_length"] = len(diff_commands)
        
        logger.info(f"Processed chunk {self.chunk_count} in {processing_time:.2f}s using {result['mode']} mode")
        
        return result
    
    def process_transcript_stream(self, transcript_chunks: list, delay: float = 1.0) -> list:
        """
        Process a stream of transcript chunks with optional delay between chunks.
        
        Args:
            transcript_chunks: List of transcript chunks to process
            delay: Delay in seconds between processing chunks (simulates real-time)
            
        Returns:
            List of results for each processed chunk
        """
        if not self.is_active:
            self.start()
        
        results = []
        
        for i, chunk in enumerate(transcript_chunks):
            result = self.process_chunk(chunk)
            results.append(result)
            
            # Add delay between chunks (except for the last one)
            if delay > 0 and i < len(transcript_chunks) - 1:
                time.sleep(delay)
        
        return results
    
    def get_current_summary(self) -> str:
        """Get the current summary state."""
        return self.current_summary
    
    def get_buffer_contents(self) -> str:
        """Get the current contents of the transcript buffer."""
        return self.transcript_buffer.get_buffer_text()
    
    def get_diff_history(self) -> list:
        """Get the history of diff commands (only available in diff mode)."""
        return self.diff_history if self.use_diff_mode else []
    
    def get_statistics(self) -> Dict[str, Any]:
        """Get processing statistics."""
        stats = {
            "total_chunks_processed": self.chunk_count,
            "total_processing_time": self.total_processing_time,
            "average_processing_time": self.total_processing_time / max(self.chunk_count, 1),
            "buffer_size": self.transcript_buffer.size(),
            "buffer_max_size": self.transcript_buffer.max_size,
            "is_active": self.is_active,
            "current_summary_length": len(self.current_summary.split()),
            "model_info": self.llm_handler.get_model_info(),
            "mode": "diff" if self.use_diff_mode else "full",
            "total_llm_tokens_generated": self.total_llm_tokens_generated
        }
        
        if self.use_diff_mode:
            stats["diff_updates_count"] = len(self.diff_history)
            stats["average_diff_size"] = (
                sum(len(d["diff_commands"]) for d in self.diff_history) / len(self.diff_history)
                if self.diff_history else 0
            )
        
        return stats
    
    def compare_efficiency(self) -> Dict[str, Any]:
        """
        Compare efficiency metrics between diff and full modes.
        
        Returns efficiency comparison data (only meaningful in diff mode).
        """
        if not self.use_diff_mode:
            return {"error": "Efficiency comparison only available in diff mode"}
        
        # Calculate approximate savings
        full_mode_tokens = self.current_summary.split() * self.chunk_count
        diff_mode_tokens = self.total_llm_tokens_generated
        
        return {
            "mode": "diff",
            "chunks_processed": self.chunk_count,
            "estimated_full_mode_tokens": len(full_mode_tokens),
            "actual_diff_mode_tokens": diff_mode_tokens,
            "token_savings_percentage": (
                (1 - diff_mode_tokens / max(len(full_mode_tokens), 1)) * 100
                if full_mode_tokens else 0
            ),
            "average_diff_size": (
                sum(len(d["diff_commands"]) for d in self.diff_history) / len(self.diff_history)
                if self.diff_history else 0
            ),
            "average_summary_size": len(self.current_summary)
        }
    
    def reset(self) -> None:
        """Reset the summarizer to initial state."""
        self.current_summary = ""
        self.chunk_count = 0
        self.total_processing_time = 0.0
        self.total_llm_tokens_generated = 0
        self.diff_history = []
        self.transcript_buffer.clear()
        logger.info("Summarizer reset to initial state")
    
    def __enter__(self):
        """Context manager entry."""
        self.start()
        return self
    
    def __exit__(self, exc_type, exc_val, exc_tb):
        """Context manager exit."""
        self.stop()
    
    def __str__(self) -> str:
        """String representation of the summarizer."""
        return (f"StreamingSummarizerDiff(chunks_processed={self.chunk_count}, "
                f"active={self.is_active}, mode={'diff' if self.use_diff_mode else 'full'}, "
                f"buffer={self.transcript_buffer})") 