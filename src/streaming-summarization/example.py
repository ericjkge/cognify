#!/usr/bin/env python3
"""
Simple example of the Streaming Summarization system.

This script demonstrates basic usage of the StreamingSummarizer with fake
transcript data to perform real-time lecture summarization.
"""

from streaming_summarizer import StreamingSummarizer
from data_generator import TranscriptGenerator


def main():
    """Main function demonstrating streaming summarization."""
    print("STREAMING SUMMARIZATION DEMO")
    print("=" * 50)
    print("This demo showcases streaming summarization using")
    print("the Llama-3.2-3B-Instruct model with HuggingFace transformers.")
    print("=" * 50)
    
    # Generate fake transcript data
    generator = TranscriptGenerator()
    transcript_chunks = generator.generate_lecture_transcript(num_chunks=6)
    
    print(f"\nGenerated {len(transcript_chunks)} transcript chunks")
    print("Starting streaming summarization...\n")
    
    # Initialize summarizer
    summarizer = StreamingSummarizer(
        buffer_size=3,  # Keep last 3 chunks in buffer
        max_summary_words=100  # Limit summary to 100 words
    )
    
    # Process chunks
    with summarizer:
        for i, chunk in enumerate(transcript_chunks, 1):
            print(f"--- Processing Chunk {i} ---")
            print(f"Input: {chunk[:80]}{'...' if len(chunk) > 80 else ''}")
            
            result = summarizer.process_chunk(chunk)
            
            print(f"Updated Summary:")
            print(f"  {result['summary']}")
            print(f"Processing time: {result['processing_time']:.2f}s")
            print(f"Buffer size: {result['buffer_size']}")
            print()
    
    # Show final statistics
    stats = summarizer.get_statistics()
    print("FINAL STATISTICS")
    print(f"Total chunks processed: {stats['total_chunks_processed']}")
    print(f"Total processing time: {stats['total_processing_time']:.2f}s")
    print(f"Average processing time: {stats['average_processing_time']:.2f}s per chunk")
    print(f"Final summary length: {stats['current_summary_length']} words")
    
    print("\nDemo completed successfully!")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nDemo interrupted by user.")
    except Exception as e:
        print(f"Demo failed with error: {e}")
        print("Please check your model path and dependencies.") 