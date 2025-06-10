import random
from typing import List


class TranscriptGenerator:
    """
    Generates fake lecture transcript data for testing streaming summarization.
    
    Creates realistic-looking transcript chunks that simulate a lecture
    on machine learning and artificial intelligence topics.
    """
    
    def __init__(self):
        """Initialize the fake transcript generator with predefined content."""
        
        # Lecture topics and content segments
        self.lecture_segments = [
            "Welcome to today's lecture on machine learning fundamentals. We'll be covering supervised learning, unsupervised learning, and reinforcement learning concepts.",
            
            "Let's start with supervised learning. In supervised learning, we have a dataset with input features and corresponding target labels. The goal is to learn a mapping function from inputs to outputs.",
            
            "Common examples of supervised learning include classification tasks, where we predict discrete categories, and regression tasks, where we predict continuous values. For instance, predicting house prices based on features like size and location.",
            
            "Now, let's discuss the training process. We split our data into training and testing sets. The model learns from the training data and we evaluate its performance on the test data to check for generalization.",
            
            "One important concept is overfitting. This happens when a model learns the training data too well, including noise and random fluctuations, making it perform poorly on new, unseen data.",
            
            "To prevent overfitting, we use techniques like cross-validation, regularization, and early stopping. Cross-validation helps us get a better estimate of model performance by using multiple train-test splits.",
            
            "Moving on to unsupervised learning. Unlike supervised learning, we don't have target labels. Instead, we try to find hidden patterns or structures in the data.",
            
            "Clustering is a popular unsupervised learning technique. Algorithms like K-means group similar data points together. This is useful for customer segmentation or organizing large datasets.",
            
            "Another unsupervised technique is dimensionality reduction. Methods like Principal Component Analysis, or PCA, help us reduce the number of features while preserving important information.",
            
            "Dimensionality reduction is particularly useful for visualization and computational efficiency. It can help us visualize high-dimensional data in 2D or 3D space.",
            
            "Now let's talk about neural networks. These are computing systems inspired by biological neural networks. They consist of layers of interconnected nodes called neurons.",
            
            "The basic building block is the perceptron, which takes weighted inputs, applies an activation function, and produces an output. Multiple perceptrons can be combined to form complex networks.",
            
            "Deep learning refers to neural networks with many hidden layers. These deep networks can learn complex patterns and have achieved remarkable success in areas like image recognition and natural language processing.",
            
            "Convolutional Neural Networks, or CNNs, are particularly effective for image processing tasks. They use filters to detect features like edges, shapes, and textures in images.",
            
            "Recurrent Neural Networks, or RNNs, are designed for sequential data like text or time series. They have memory that allows them to remember previous inputs in the sequence.",
            
            "Training neural networks involves backpropagation, where we calculate gradients and update weights to minimize the loss function. This process requires careful tuning of hyperparameters.",
            
            "Common challenges in machine learning include bias and variance tradeoff, selecting appropriate evaluation metrics, and dealing with imbalanced datasets where some classes are underrepresented.",
            
            "Feature engineering is crucial for model performance. This involves selecting, transforming, and creating relevant features from raw data. Domain knowledge often plays a key role here.",
            
            "Model evaluation requires choosing appropriate metrics. For classification, we might use accuracy, precision, recall, or F1-score. For regression, common metrics include mean squared error and R-squared.",
            
            "In conclusion, machine learning is a powerful tool for extracting insights from data. The key is understanding which algorithms to use for different types of problems and data.",
            
            "Remember to always start with simple models before moving to complex ones. Often, a well-tuned simple model outperforms a poorly configured complex model.",
            
            "That concludes today's lecture. Next time, we'll dive deeper into specific algorithms and work through practical examples. Thank you for your attention, and I'll see you in the next class."
        ]
        
        # Random filler phrases to make transcripts more realistic
        self.filler_phrases = [
            "Um, so",
            "As you can see",
            "Now, what's important here is",
            "Let me explain this further",
            "This is a key concept",
            "You might be wondering",
            "To put it simply",
            "In other words",
            "For example",
            "Moving forward",
            "At this point",
            "What we need to understand is"
        ]
        
        self.transition_phrases = [
            "Now, let's move on to",
            "The next topic we'll cover is",
            "This brings us to",
            "Another important aspect is",
            "Building on what we just discussed",
            "Related to this is",
            "This connects to"
        ]
    
    def generate_chunk(self, base_segment: str, add_fillers: bool = True) -> str:
        """
        Generate a single transcript chunk with optional filler phrases.
        
        Args:
            base_segment: Base content for the chunk
            add_fillers: Whether to add realistic filler phrases
            
        Returns:
            Generated transcript chunk
        """
        chunk = base_segment
        
        if add_fillers and random.random() < 0.3:  # 30% chance to add filler
            filler = random.choice(self.filler_phrases)
            # Insert filler at random position
            sentences = chunk.split('. ')
            if len(sentences) > 1:
                insert_pos = random.randint(0, len(sentences) - 1)
                sentences[insert_pos] = f"{filler}, {sentences[insert_pos].lower()}"
                chunk = '. '.join(sentences)
        
        return chunk
    
    def generate_lecture_transcript(self, 
                                  num_chunks: int = None, 
                                  add_fillers: bool = True,
                                  shuffle: bool = False) -> List[str]:
        """
        Generate a complete lecture transcript as a list of chunks.
        
        Args:
            num_chunks: Number of chunks to generate. If None, uses all segments.
            add_fillers: Whether to add realistic filler phrases
            shuffle: Whether to shuffle the order of segments
            
        Returns:
            List of transcript chunks
        """
        segments = self.lecture_segments.copy()
        
        if shuffle:
            random.shuffle(segments)
        
        if num_chunks is not None:
            segments = segments[:num_chunks]
        
        chunks = []
        for segment in segments:
            chunk = self.generate_chunk(segment, add_fillers)
            chunks.append(chunk)
        
        return chunks
    
    def generate_custom_chunks(self, topics: List[str], sentences_per_chunk: int = 2) -> List[str]:
        """
        Generate custom transcript chunks based on provided topics.
        
        Args:
            topics: List of topics to create chunks about
            sentences_per_chunk: Number of sentences per chunk
            
        Returns:
            List of generated transcript chunks
        """
        chunks = []
        
        for topic in topics:
            chunk_sentences = []
            
            # Create sentences about the topic
            intro_templates = [
                f"Let's discuss {topic}",
                f"Now we'll cover {topic}",
                f"An important concept is {topic}",
                f"Today we'll explore {topic}"
            ]
            
            detail_templates = [
                f"This involves understanding how {topic} works in practice",
                f"The key principles of {topic} include several important aspects",
                f"When working with {topic}, we need to consider various factors",
                f"Applications of {topic} can be found in many real-world scenarios"
            ]
            
            chunk_sentences.append(random.choice(intro_templates))
            
            for _ in range(sentences_per_chunk - 1):
                chunk_sentences.append(random.choice(detail_templates))
            
            chunk = '. '.join(chunk_sentences) + '.'
            chunks.append(chunk)
        
        return chunks
    
    def generate_short_chunks(self, base_text: str, chunk_size: int = 50) -> List[str]:
        """
        Split a long text into smaller chunks of approximately equal size.
        
        Args:
            base_text: Long text to split into chunks
            chunk_size: Approximate number of words per chunk
            
        Returns:
            List of text chunks
        """
        words = base_text.split()
        chunks = []
        
        for i in range(0, len(words), chunk_size):
            chunk_words = words[i:i + chunk_size]
            chunk = ' '.join(chunk_words)
            chunks.append(chunk)
        
        return chunks
    
    def get_sample_topics(self) -> List[str]:
        """Get a list of sample topics for custom chunk generation."""
        return [
            "linear regression",
            "decision trees", 
            "neural networks",
            "data preprocessing",
            "model evaluation",
            "feature selection",
            "ensemble methods",
            "deep learning",
            "natural language processing",
            "computer vision"
        ]
    
    def simulate_real_time_stream(self, chunks: List[str], delay_range: tuple = (1, 3)) -> List[str]:
        """
        Add realistic timing information to simulate real-time transcript chunks.
        
        Args:
            chunks: List of transcript chunks
            delay_range: Range of delays between chunks (min, max) in seconds
            
        Returns:
            List of chunks with timing information
        """
        timed_chunks = []
        
        for i, chunk in enumerate(chunks):
            delay = random.uniform(delay_range[0], delay_range[1])
            timed_chunk = f"[{delay:.1f}s] {chunk}"
            timed_chunks.append(timed_chunk)
        
        return timed_chunks 