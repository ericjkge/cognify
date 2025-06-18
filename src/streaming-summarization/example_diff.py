#!/usr/bin/env python3
"""
Example demonstrating diff-based streaming summarization.

This script shows how the diff-based approach is more efficient than
regenerating the entire summary for each chunk.
"""

from streaming_summarizer_diff import StreamingSummarizerDiff
from data_generator import TranscriptGenerator
import json


def print_diff_commands(diff_text: str, chunk_num: int):
    """Pretty print diff commands."""
    print(f"\nDiff Commands for Chunk {chunk_num}:")
    print("-" * 50)
    if diff_text:
        lines = diff_text.strip().split('\n')
        for line in lines:
            if line.strip():
                if line.upper().startswith('ADD'):
                    print(f"  + {line}")
                elif line.upper().startswith('DELETE'):
                    print(f"  - {line}")
                elif line.upper().startswith('MODIFY'):
                    print(f"  * {line}")
                else:
                    print(f"    {line}")
    else:
        print("  No changes needed")
    print("-" * 50)


def main():
    """Main function demonstrating diff-based streaming summarization."""
    print("Diff-Based Streaming Summarization Demo")
    print("=" * 70)
    print("This demo showcases the efficient diff-based summarization approach")
    print("where only changes are generated instead of regenerating the full summary.")
    print("=" * 70)
    
    # Generate fake transcript data
    generator = TranscriptGenerator()
    transcript_chunks = generator.generate_lecture_transcript()
    
    print(f"\nGenerated {len(transcript_chunks)} transcript chunks")
    print("\n" + "="*70 + "\n")
    
    # Initialize summarizer in diff mode
    summarizer = StreamingSummarizerDiff(
        buffer_size=3,
        use_diff_mode=True  # Enable diff mode
    )
    
    # Process chunks
    with summarizer:
        for i, chunk in enumerate(transcript_chunks, 1):
            print(f"CHUNK {i}: {chunk[:100]}...")
            
            result = summarizer.process_chunk(chunk)
            
            # Show diff commands
            if "diff_commands" in result:
                print_diff_commands(result["diff_commands"], i)
            
            # Show updated summary
            print(f"\nUpdated Summary ({result['summary_length_words']} words):")
            print("-" * 50)
            # Print summary with line numbers for clarity
            for j, line in enumerate(result['summary'].split('\n'), 1):
                if line.strip():
                    print(f"{j}: {line}")
            print("-" * 50)
            
            # Show efficiency metrics
            print(f"\nPerformance:")
            print(f"  Processing time: {result['processing_time']:.2f}s")
            print(f"  Mode: {result['mode']}")
            if "diff_length" in result:
                print(f"  Diff size: {result['diff_length']} characters")
            print(f"  Total tokens generated: {result['total_tokens_generated']}")
            
            print("\n" + "="*70 + "\n")
    
    # Show final statistics and efficiency comparison
    print("\nFinal Statistics")
    print("=" * 70)
    
    stats = summarizer.get_statistics()
    print(f"Total chunks processed: {stats['total_chunks_processed']}")
    print(f"Total processing time: {stats['total_processing_time']:.2f}s")
    print(f"Average processing time: {stats['average_processing_time']:.2f}s per chunk")
    print(f"Final summary length: {stats['current_summary_length']} words")
    print(f"Total LLM tokens generated: {stats['total_llm_tokens_generated']}")
    
    if stats['mode'] == 'diff':
        print(f"\nDiff-specific stats:")
        print(f"  Number of diff updates: {stats['diff_updates_count']}")
        print(f"  Average diff size: {stats['average_diff_size']:.0f} characters")
    
    # Show efficiency comparison
    efficiency = summarizer.compare_efficiency()
    if "error" not in efficiency:
        print(f"\nEfficiency Comparison (Diff vs Full Mode)")
        print("=" * 70)
        print(f"Estimated tokens if using full mode: {efficiency['estimated_full_mode_tokens']}")
        print(f"Actual tokens used in diff mode: {efficiency['actual_diff_mode_tokens']}")
        print(f"Token savings: {efficiency['token_savings_percentage']:.1f}%")
        print(f"\nThe diff-based approach is significantly more efficient.")
    
    # Show diff history summary
    print(f"\nDiff History Summary")
    print("=" * 70)
    diff_history = summarizer.get_diff_history()
    for item in diff_history[:3]:  # Show first 3 for brevity
        print(f"Chunk {item['chunk_number']}: {len(item['diff_commands'])} characters of diff commands")
    if len(diff_history) > 3:
        print(f"... and {len(diff_history) - 3} more updates")
    
    print("\nDemo completed successfully.")


def compare_modes():
    """Compare diff mode vs full mode efficiency."""
    print("\n\nComparing Diff Mode vs Full Mode")
    print("=" * 70)
    
    # Generate test data
    generator = TranscriptGenerator()
    transcript_chunks = generator.generate_lecture_transcript(num_chunks=5)
    
    # Test diff mode
    print("\n1. Testing DIFF mode...")
    summarizer_diff = StreamingSummarizerDiff(buffer_size=3, use_diff_mode=True)
    
    with summarizer_diff:
        for chunk in transcript_chunks:
            summarizer_diff.process_chunk(chunk)
    
    diff_stats = summarizer_diff.get_statistics()
    
    # Test full mode
    print("\n2. Testing FULL mode...")
    summarizer_full = StreamingSummarizerDiff(buffer_size=3, use_diff_mode=False)
    
    with summarizer_full:
        for chunk in transcript_chunks:
            summarizer_full.process_chunk(chunk)
    
    full_stats = summarizer_full.get_statistics()
    
    # Compare results
    print("\nComparison Results")
    print("=" * 70)
    print(f"{'Metric':<30} {'Diff Mode':<15} {'Full Mode':<15} {'Savings':<15}")
    print("-" * 70)
    
    diff_tokens = diff_stats['total_llm_tokens_generated']
    full_tokens = full_stats['total_llm_tokens_generated']
    token_savings = (1 - diff_tokens / full_tokens) * 100 if full_tokens > 0 else 0
    
    print(f"{'Total tokens generated':<30} {diff_tokens:<15} {full_tokens:<15} {f'{token_savings:.1f}%':<15}")
    print(f"{'Avg processing time (s)':<30} {diff_stats['average_processing_time']:<15.2f} {full_stats['average_processing_time']:<15.2f}")
    print(f"{'Final summary length (words)':<30} {diff_stats['current_summary_length']:<15} {full_stats['current_summary_length']:<15}")
    
    print("\nDiff mode is more efficient while producing similar quality summaries.")


if __name__ == "__main__":
    try:
        # Run main demo
        main()
        
        # Optionally run comparison
        response = input("\n\nWould you like to see a comparison between diff and full modes? (y/n): ")
        if response.lower() == 'y':
            compare_modes()
            
    except KeyboardInterrupt:
        print("\n\nDemo interrupted by user.")
    except Exception as e:
        print(f"\nDemo failed with error: {e}")
        print("Please check your model path and dependencies.") 