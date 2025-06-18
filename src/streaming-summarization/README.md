# Streaming Summarization

A real-time streaming summarization system for lecture transcripts using HuggingFace Transformers and the Qwen3-4B model.

## Overview

This system implements a **sliding window streaming summarization algorithm** that processes incoming transcript chunks and maintains a coherent, evolving summary in real-time. The algorithm uses a state-based approach where each new transcript chunk updates the existing summary.

### Key Innovation: Diff-Based Updates

The system now supports **diff-based summarization**, where instead of regenerating the entire summary for each chunk, the LLM outputs only the changes (diff commands) needed to update the existing summary. This approach significantly reduces token usage and improves efficiency.

## Architecture

### Core Algorithm: Sliding Window with State

The system implements the streaming summarization algorithm as follows:

1. **Initialization**: Load the pre-trained LLM and initialize empty state
2. **Streaming Process**: For each incoming transcript chunk:
   - Add chunk to sliding window buffer
   - Generate updated summary using LLM with previous summary as context
   - Update the summary state
   - Stream the output to user
3. **State Management**: Maintain coherent summaries across chunks using prompt engineering

### System Components

```
Transcript Stream  -->  TranscriptBuffer  -->  StreamingSummarizer
   (chunks)          (Sliding Window)         (Main Controller)
                                                      |
                                                      v
Updated Summary  <--  LLMHandler  <--  Prompt Engineering
   (Output)        (HuggingFace)      & State Management
```

## Diff-Based vs Full Mode Comparison

| Aspect | Full Mode | Diff Mode |
|--------|-----------|-----------|
| **Token Usage** | Regenerates entire summary each time | Only generates changes |
| **Efficiency** | O(n²) tokens for n chunks | O(n) tokens for n chunks |
| **Output Size** | Grows with summary length | Stays small (only diffs) |
| **Best For** | Short sessions, simple summaries | Long lectures, complex summaries |

## Installation

1. Install dependencies:
```bash
pip install -r requirements.txt
```

2. Ensure the Qwen3-4B model is available in the `models/` directory.

## Quick Start

### Basic Usage

```python
from streaming_summarizer_diff import StreamingSummarizerDiff
from data_generator import TranscriptGenerator

# Generate test data
generator = TranscriptGenerator()
transcript_chunks = generator.generate_lecture_transcript(num_chunks=5)

# Initialize summarizer with diff mode (recommended)
summarizer = StreamingSummarizerDiff(
    buffer_size=3,
    use_diff_mode=True  # Enable efficient diff-based updates
)

# Process transcript stream
with summarizer:
    for chunk in transcript_chunks:
        result = summarizer.process_chunk(chunk)
        print(f"Updated Summary: {result['summary']}")
        if "diff_commands" in result:
            print(f"Diff Commands: {result['diff_commands']}")
```

### Using Traditional Full Mode

```python
# For comparison or simpler use cases
summarizer = StreamingSummarizerDiff(
    buffer_size=3,
    use_diff_mode=False  # Use traditional full regeneration
)
```



## Modules

### Core Modules

#### 1. `streaming_summarizer_diff.py`
Enhanced main controller supporting both diff and full modes.

**Key Methods:**
- `process_chunk(chunk)`: Process a single transcript chunk
- `get_diff_history()`: Get history of all diff commands
- `compare_efficiency()`: Compare token usage between modes
- `get_statistics()`: Get processing statistics and metrics

#### 2. `diff_handler.py`
Handles parsing and applying diff commands.

**Key Features:**
- Parse LLM-generated diff commands
- Apply diffs to update summaries
- Validate diff operations
- Support for ADD, DELETE, MODIFY operations

#### 3. `llm_handler_diff.py`
Specialized LLM handler for generating diff commands.

**Key Features:**
- Prompt engineering for diff generation
- Line-numbered summary formatting
- Efficient token usage

### Supporting Modules

#### 4. `streaming_summarizer.py`
Original controller class (maintained for compatibility).

#### 5. `transcript_buffer.py`
Manages the sliding window buffer of transcript chunks.

**Features:**
- Fixed-size buffer with automatic old chunk removal
- Text aggregation and chunk retrieval methods
- Buffer state monitoring

#### 6. `llm_handler.py`
Original LLM handler for full summary regeneration.

#### 7. `data_generator.py`
Generates realistic fake transcript data for testing and demonstration.

#### 8. `example_diff.py`
Comprehensive demo showcasing diff-based summarization with efficiency comparisons.

## Configuration Options

### StreamingSummarizer Parameters

- `model_path`: Path to the pre-trained model (default: "models/Qwen3-4B")
- `buffer_size`: Number of chunks to keep in sliding window (default: 5)
- `max_summary_words`: Maximum words in summary (None for growing summaries)
- `device`: Device to run model on ("cpu", "cuda", or None for auto-detect)

### LLMHandler Parameters

- `max_new_tokens`: Maximum tokens to generate (default: 150)
- `temperature`: Sampling temperature (default: 0.7)
- Prompt engineering templates for different scenarios

## Algorithm Details

### Sliding Window Approach

The system uses a sliding window to manage context:

1. **Buffer Management**: Maintains last N chunks in memory
2. **Context Preservation**: Provides recent context to LLM while managing memory
3. **State Continuity**: Previous summary serves as anchor for coherent updates

### Prompt Engineering

Two types of prompts are used:

1. **Initial Summary**: For the first chunk
```
You are a real-time lecture summarizer. Create a concise summary of the following lecture transcript chunk.

Transcript Chunk: {chunk}

Summary:
```

2. **Update Summary**: For subsequent chunks
```
You are a real-time lecture summarizer. Update the previous summary with new information. Do not repeat information.

Previous Summary: {previous_summary}
New Transcript Chunk: {chunk}

Updated Summary:
```

## Example Output

Input transcript chunks about machine learning:

**Chunk 1**: "Welcome to today's lecture on machine learning fundamentals..."
**Summary 1**: "Introduction to machine learning fundamentals covering supervised, unsupervised, and reinforcement learning."

**Chunk 2**: "Let's start with supervised learning. In supervised learning, we have datasets with input features and target labels..."
**Summary 2**: "Introduction to machine learning fundamentals. Supervised learning uses labeled datasets to learn mapping functions from inputs to outputs for classification and regression tasks."

**Chunk 3**: "Common examples include predicting house prices based on size and location..."
**Summary 3**: "Machine learning lecture covering supervised learning which uses labeled datasets for classification and regression. Examples include house price prediction using features like size and location."

## Diff Command Format

The diff-based mode uses these commands:

```
ADD AFTER LINE X: New content to add after line X
DELETE LINE X: Remove line X  
MODIFY LINE X: Old content -> New content
```

Example diff output:
```
ADD AFTER LINE 2: The professor introduced gradient descent
MODIFY LINE 4: Basic ML concepts -> Basic ML concepts including neural networks
DELETE LINE 7:
```

## Testing

Run the diff-based example:

```bash
python example_diff.py
```

This demonstrates:
- Diff-based streaming summarization
- Efficiency comparisons between modes
- Visual diff command display

Run the original example:

```bash
python example.py
```