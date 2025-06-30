from typing import Optional, Dict, Any
import time
import logging

from transcript_buffer import TranscriptBuffer
from llm_handler import LLMHandler

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class StreamingSummarizer:
    """
    Main class for streaming summarization of lecture transcripts.
    
    Implements the sliding window algorithm with state management to maintain
    coherent, evolving summaries as new transcript chunks are processed.
    """
    
    def __init__(self, 
                 model_path: str = "models/Llama-3.2-3B-Instruct",
                 buffer_size: int = 5,
                 max_summary_words: Optional[int] = None,
                 device: Optional[str] = None):
        """
        Initialize the streaming summarizer.
        
        Args:
            model_path: Path to the pre-trained LLM
            buffer_size: Size of the sliding window transcript buffer
            max_summary_words: Maximum words in the summary (None for growing summaries)
            device: Device to run the model on
        """
        self.buffer_size = buffer_size
        self.max_summary_words = max_summary_words
        
        # Initialize components
        self.transcript_buffer = TranscriptBuffer(max_size=buffer_size)
        self.llm_handler = LLMHandler(model_path=model_path, device=device)
        
        # State management
        self.current_summary = ""
        self.chunk_count = 0
        self.total_processing_time = 0.0
        self.is_active = False
        
        logger.info(f"StreamingSummarizer initialized with buffer size {buffer_size}")
    
    def start(self) -> None:
        """Start the streaming summarization session."""
        self.is_active = True
        self.current_summary = ""
        self.chunk_count = 0
        self.total_processing_time = 0.0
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
            Dictionary containing the updated summary and processing metadata
        """
        if not self.is_active:
            raise RuntimeError("Summarizer is not active. Call start() first.")
        
        start_time = time.time()
        
        # Add chunk to buffer
        self.transcript_buffer.add_chunk(transcript_chunk)
        self.chunk_count += 1
        
        # Generate updated summary
        try:
            updated_summary = self.llm_handler.update_summary(
                previous_summary=self.current_summary,
                new_chunk=transcript_chunk,
                max_words=self.max_summary_words
            )
            
            # Update state
            previous_summary = self.current_summary
            self.current_summary = updated_summary
            
        except Exception as e:
            logger.error(f"Failed to process chunk {self.chunk_count}: {e}")
            updated_summary = self.current_summary  # Keep previous summary on error
        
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
            "chunk_added": transcript_chunk[:100] + "..." if len(transcript_chunk) > 100 else transcript_chunk
        }
        
        logger.info(f"Processed chunk {self.chunk_count} in {processing_time:.2f}s")
        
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
    
    def get_statistics(self) -> Dict[str, Any]:
        """Get processing statistics."""
        return {
            "total_chunks_processed": self.chunk_count,
            "total_processing_time": self.total_processing_time,
            "average_processing_time": self.total_processing_time / max(self.chunk_count, 1),
            "buffer_size": self.transcript_buffer.size(),
            "buffer_max_size": self.transcript_buffer.max_size,
            "is_active": self.is_active,
            "current_summary_length": len(self.current_summary.split()),
            "model_info": self.llm_handler.get_model_info()
        }
    
    def reset(self) -> None:
        """Reset the summarizer to initial state."""
        self.current_summary = ""
        self.chunk_count = 0
        self.total_processing_time = 0.0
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
        return (f"StreamingSummarizer(chunks_processed={self.chunk_count}, "
                f"active={self.is_active}, "
                f"buffer={self.transcript_buffer})") 