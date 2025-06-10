# Streaming Summarization

A real-time streaming summarization system for lecture transcripts using HuggingFace Transformers and the Llama-3.2-3B-Instruct model.

## Overview

This system implements a **sliding window streaming summarization algorithm** that processes incoming transcript chunks and maintains a coherent, evolving summary in real-time. The algorithm uses a state-based approach where each new transcript chunk updates the existing summary rather than creating a summary from scratch.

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
┌─────────────────────┐    ┌──────────────────────┐    ┌─────────────────────┐
│ Transcript Stream   │───▶│ TranscriptBuffer     │───▶│ StreamingSummarizer │
│ (chunks)            │    │ (Sliding Window)     │    │ (Main Controller)   │
└─────────────────────┘    └──────────────────────┘    └─────────────────────┘
                                                                  │
                                                                  ▼
┌─────────────────────┐    ┌──────────────────────┐    ┌─────────────────────┐
│ Updated Summary     │◀───│ LLMHandler           │◀───│ Prompt Engineering  │
│ (Output)            │    │ (HuggingFace Model)  │    │ & State Management  │
└─────────────────────┘    └──────────────────────┘    └─────────────────────┘
```

## Installation

1. Clone the repository:
```bash
git clone <repository-url>
cd streaming-summarization
```

2. Install dependencies:
```bash
pip install -r requirements.txt
```

3. Ensure the Llama-3.2-3B-Instruct model is available in the `models/` directory.

## Quick Start

### Basic Usage

```python
from streaming_summarizer import StreamingSummarizer
from data_generator import TranscriptGenerator

# Generate test data
generator = TranscriptGenerator()
transcript_chunks = generator.generate_lecture_transcript(num_chunks=5)

# Initialize summarizer
summarizer = StreamingSummarizer(
    buffer_size=3,
    max_summary_words=100
)

# Process transcript stream
with summarizer:
    for chunk in transcript_chunks:
        result = summarizer.process_chunk(chunk)
        print(f"Updated Summary: {result['summary']}")
```



## Modules

### 1. `streaming_summarizer.py`
Main controller class that orchestrates the streaming summarization process.

**Key Methods:**
- `process_chunk(chunk)`: Process a single transcript chunk
- `process_transcript_stream(chunks)`: Process multiple chunks with timing
- `get_statistics()`: Get processing statistics and metrics

### 2. `transcript_buffer.py`
Manages the sliding window buffer of transcript chunks.

**Features:**
- Fixed-size buffer with automatic old chunk removal
- Text aggregation and chunk retrieval methods
- Buffer state monitoring

### 3. `llm_handler.py`
Handles LLM operations including model loading and prompt engineering.

**Key Features:**
- HuggingFace transformers integration
- Optimized prompt templates for summary updates
- Configurable generation parameters

### 4. `data_generator.py`
Generates realistic fake transcript data for testing and demonstration.

**Capabilities:**
- Machine learning lecture content
- Realistic filler phrases and transitions
- Custom topic generation
- Real-time streaming simulation

### 5. `example.py`
Simple demonstration script showing basic usage.

## Configuration Options

### StreamingSummarizer Parameters

- `model_path`: Path to the pre-trained model (default: "models/Llama-3.2-3B-Instruct")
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

## Performance Characteristics

- **Latency**: ~1-3 seconds per chunk (depends on model size and hardware)
- **Memory**: Constant memory usage with sliding window
- **Scalability**: Handles continuous streams without memory growth
- **Quality**: Maintains coherent summaries across long transcripts

## Example Output

Input transcript chunks about machine learning:

**Chunk 1**: "Welcome to today's lecture on machine learning fundamentals..."
**Summary 1**: "Introduction to machine learning fundamentals covering supervised, unsupervised, and reinforcement learning."

**Chunk 2**: "Let's start with supervised learning. In supervised learning, we have datasets with input features and target labels..."
**Summary 2**: "Introduction to machine learning fundamentals. Supervised learning uses labeled datasets to learn mapping functions from inputs to outputs for classification and regression tasks."

**Chunk 3**: "Common examples include predicting house prices based on size and location..."
**Summary 3**: "Machine learning lecture covering supervised learning which uses labeled datasets for classification and regression. Examples include house price prediction using features like size and location."

## Testing

Run the simple example:

```bash
python example.py
```

This demonstrates basic streaming summarization functionality.

## Customization

### Custom Transcript Sources

Replace the `TranscriptGenerator` with your own transcript source:

```python
def process_real_transcript(audio_stream):
    summarizer = StreamingSummarizer()
    
    with summarizer:
        for chunk in audio_stream:
            # Convert audio to text (using your ASR system)
            text_chunk = asr_system.transcribe(chunk)
            
            # Process the text chunk
            result = summarizer.process_chunk(text_chunk)
            yield result['summary']
```

### Custom Models

Use different HuggingFace models:

```python
summarizer = StreamingSummarizer(
    model_path="microsoft/DialoGPT-large",  # Different model
    buffer_size=3
)
```