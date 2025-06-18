#!/usr/bin/env python3
"""
Test script to verify Qwen model integration works correctly.
"""

from streaming_summarizer_diff import StreamingSummarizerDiff
from data_generator import TranscriptGenerator
import logging

# Enable debug logging
logging.basicConfig(level=logging.DEBUG)


def test_basic_functionality():
    """Test basic summarization with a few chunks."""
    print("Testing Qwen3-4B Integration")
    print("=" * 50)
    
    # Generate simple test data
    generator = TranscriptGenerator()
    chunks = [
        "Welcome to today's lecture on machine learning fundamentals.",
        "We'll be covering supervised learning, unsupervised learning, and reinforcement learning.",
        "Let's start with supervised learning, which uses labeled data to train models."
    ]
    
    # Test diff mode
    print("\n1. Testing DIFF mode:")
    print("-" * 30)
    
    summarizer_diff = StreamingSummarizerDiff(
        buffer_size=3,
        use_diff_mode=True
    )
    
    with summarizer_diff:
        for i, chunk in enumerate(chunks, 1):
            print(f"\nProcessing chunk {i}: {chunk}")
            result = summarizer_diff.process_chunk(chunk)
            
            print(f"Summary: {result['summary']}")
            if "diff_commands" in result:
                print(f"Diff commands: {result['diff_commands']}")
            print(f"Tokens generated: {result['total_tokens_generated']}")
    
    # Test full mode
    print("\n\n2. Testing FULL mode:")
    print("-" * 30)
    
    summarizer_full = StreamingSummarizerDiff(
        buffer_size=3,
        use_diff_mode=False
    )
    
    with summarizer_full:
        for i, chunk in enumerate(chunks, 1):
            print(f"\nProcessing chunk {i}: {chunk}")
            result = summarizer_full.process_chunk(chunk)
            
            print(f"Summary: {result['summary']}")
            print(f"Tokens generated: {result['total_tokens_generated']}")
    
    print("\nTest completed.")


def test_error_handling():
    """Test error handling with edge cases."""
    print("\n\nTesting Error Handling")
    print("=" * 50)
    
    summarizer = StreamingSummarizerDiff(use_diff_mode=True)
    
    with summarizer:
        # Test empty chunk
        print("\n1. Testing empty chunk:")
        result = summarizer.process_chunk("")
        print(f"Result: {result['summary']}")
        
        # Test very long chunk
        print("\n2. Testing very long chunk:")
        long_chunk = " ".join(["This is a very long sentence."] * 100)
        result = summarizer.process_chunk(long_chunk)
        print(f"Summary length: {len(result['summary'].split())} words")
        
        # Test special characters
        print("\n3. Testing special characters:")
        special_chunk = "The formula is: f(x) = x^2 + 2*x - 1. Also, we have <tag> and [brackets]."
        result = summarizer.process_chunk(special_chunk)
        print(f"Summary: {result['summary']}")


if __name__ == "__main__":
    try:
        test_basic_functionality()
        test_error_handling()
    except Exception as e:
        print(f"\nTest failed with error: {e}")
        import traceback
        traceback.print_exc() 