from collections import deque
from typing import List, Optional


class TranscriptBuffer:
    """
    Manages a sliding window buffer of transcript chunks for streaming summarization.
    
    This buffer maintains a fixed-size window of the most recent transcript chunks,
    automatically removing older chunks as new ones are added.
    """
    
    def __init__(self, max_size: int = 5):
        """
        Initialize the transcript buffer.
        
        Args:
            max_size: Maximum number of transcript chunks to keep in the buffer
        """
        self.max_size = max_size
        self.buffer = deque(maxlen=max_size)
        self.total_chunks_processed = 0
    
    def add_chunk(self, chunk: str) -> None:
        """
        Add a new transcript chunk to the buffer.
        
        Args:
            chunk: The transcript chunk to add
        """
        if chunk.strip():  # Only add non-empty chunks
            self.buffer.append(chunk.strip())
            self.total_chunks_processed += 1
    
    def get_recent_chunks(self, num_chunks: Optional[int] = None) -> List[str]:
        """
        Get the most recent transcript chunks.
        
        Args:
            num_chunks: Number of chunks to retrieve. If None, returns all chunks in buffer.
            
        Returns:
            List of recent transcript chunks
        """
        if num_chunks is None:
            return list(self.buffer)
        
        return list(self.buffer)[-num_chunks:] if num_chunks > 0 else []
    
    def get_buffer_text(self, separator: str = " ") -> str:
        """
        Get all chunks in the buffer as a single text string.
        
        Args:
            separator: String to use for joining chunks
            
        Returns:
            Combined text of all chunks in buffer
        """
        return separator.join(self.buffer)
    
    def clear(self) -> None:
        """Clear all chunks from the buffer."""
        self.buffer.clear()
        self.total_chunks_processed = 0
    
    def is_empty(self) -> bool:
        """Check if the buffer is empty."""
        return len(self.buffer) == 0
    
    def size(self) -> int:
        """Get the current number of chunks in the buffer."""
        return len(self.buffer)
    
    def is_full(self) -> bool:
        """Check if the buffer is at maximum capacity."""
        return len(self.buffer) == self.max_size
    
    def __len__(self) -> int:
        """Return the number of chunks in the buffer."""
        return len(self.buffer)
    
    def __str__(self) -> str:
        """String representation of the buffer."""
        return f"TranscriptBuffer(size={len(self.buffer)}/{self.max_size}, total_processed={self.total_chunks_processed})" 