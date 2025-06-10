import torch
from transformers import AutoTokenizer, AutoModelForCausalLM
from typing import Optional
import logging

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class LLMHandler:
    """
    Handles LLM operations for streaming summarization using HuggingFace transformers.
    
    This class manages model loading, prompt engineering, and text generation
    for updating summaries based on new transcript chunks.
    """
    
    def __init__(self, model_path: str = "models/Llama-3.2-3B-Instruct", device: Optional[str] = None):
        """
        Initialize the LLM handler.
        
        Args:
            model_path: Path to the pre-trained model
            device: Device to run the model on. If None, auto-detects.
        """
        self.model_path = model_path
        self.device = device or ("cuda" if torch.cuda.is_available() else "cpu")
        
        logger.info(f"Loading model from {model_path} on device {self.device}")
        
        # Load tokenizer and model
        self.tokenizer = self._load_tokenizer()
        self.model = self._load_model()
        
        logger.info("Model loaded successfully")
    
    def _load_tokenizer(self) -> AutoTokenizer:
        """Load the tokenizer for the model."""
        try:
            tokenizer = AutoTokenizer.from_pretrained(self.model_path)
            if tokenizer.pad_token is None:
                tokenizer.pad_token = tokenizer.eos_token
            return tokenizer
        except Exception as e:
            logger.error(f"Failed to load tokenizer: {e}")
            raise
    
    def _load_model(self) -> AutoModelForCausalLM:
        """Load the language model."""
        try:
            model = AutoModelForCausalLM.from_pretrained(
                self.model_path,
                torch_dtype=torch.bfloat16,
                device_map="auto" if self.device == "cuda" else None,
                trust_remote_code=True
            )
            
            if self.device == "cpu":
                model = model.to(self.device)
                
            model.eval()
            return model
        except Exception as e:
            logger.error(f"Failed to load model: {e}")
            raise
    
    def create_prompt(self, previous_summary: str, new_chunk: str, max_words: Optional[int] = None) -> str:
        """
        Create a prompt for updating the summary with new transcript chunk.
        
        Args:
            previous_summary: The current summary state
            new_chunk: New transcript chunk to incorporate
            max_words: Maximum words for the updated summary (optional)
            
        Returns:
            Formatted prompt for the LLM
        """
        length_constraint = f" (max {max_words} words)" if max_words else ""
        
        if not previous_summary.strip():
            # First chunk - create initial summary
            prompt = f"""You are a real-time lecture summarizer. Create a concise summary of the following lecture transcript chunk{length_constraint}.

Transcript Chunk:
{new_chunk}

Summary:"""
        else:
            # Update existing summary
            prompt = f"""You are a real-time lecture summarizer. Your task is to update the previous summary with the new information from the latest part of the lecture transcript. Do not repeat information. Keep the summary concise and coherent{length_constraint}.

Previous Summary:
{previous_summary}

New Transcript Chunk:
{new_chunk}

Updated Summary:"""
        
        return prompt
    
    def generate_summary(self, prompt: str, max_new_tokens: int = 150, temperature: float = 0.7) -> str:
        """
        Generate an updated summary using the LLM.
        
        Args:
            prompt: The formatted prompt for the LLM
            max_new_tokens: Maximum number of new tokens to generate
            temperature: Sampling temperature for generation
            
        Returns:
            Generated summary text
        """
        try:
            # Tokenize input
            inputs = self.tokenizer(prompt, return_tensors="pt", truncation=True, max_length=2048)
            inputs = {k: v.to(self.device) for k, v in inputs.items()}
            
            # Generate response
            with torch.no_grad():
                outputs = self.model.generate(
                    **inputs,
                    max_new_tokens=max_new_tokens,
                    temperature=temperature,
                    do_sample=True,
                    pad_token_id=self.tokenizer.eos_token_id,
                    eos_token_id=self.tokenizer.eos_token_id,
                )
            
            # Decode and extract only the new tokens
            full_response = self.tokenizer.decode(outputs[0], skip_special_tokens=True)
            summary = full_response[len(prompt):].strip()
            
            # Clean up the response
            summary = self._clean_summary(summary)
            
            return summary
            
        except Exception as e:
            logger.error(f"Failed to generate summary: {e}")
            return previous_summary if 'previous_summary' in locals() else ""
    
    def _clean_summary(self, summary: str) -> str:
        """
        Clean and post-process the generated summary.
        
        Args:
            summary: Raw generated summary
            
        Returns:
            Cleaned summary
        """
        # Remove any unwanted patterns or artifacts
        summary = summary.strip()
        
        # Remove duplicate sentences (basic deduplication)
        sentences = summary.split('.')
        unique_sentences = []
        seen = set()
        
        for sentence in sentences:
            sentence = sentence.strip()
            if sentence and sentence.lower() not in seen:
                unique_sentences.append(sentence)
                seen.add(sentence.lower())
        
        return '. '.join(unique_sentences).strip()
    
    def update_summary(self, previous_summary: str, new_chunk: str, 
                      max_words: Optional[int] = None, max_new_tokens: int = 150) -> str:
        """
        High-level method to update summary with new transcript chunk.
        
        Args:
            previous_summary: Current summary state
            new_chunk: New transcript chunk to incorporate
            max_words: Maximum words for updated summary
            max_new_tokens: Maximum new tokens to generate
            
        Returns:
            Updated summary
        """
        prompt = self.create_prompt(previous_summary, new_chunk, max_words)
        return self.generate_summary(prompt, max_new_tokens)
    
    def get_model_info(self) -> dict:
        """Get information about the loaded model."""
        return {
            "model_path": self.model_path,
            "device": self.device,
            "vocab_size": self.tokenizer.vocab_size,
            "model_max_length": getattr(self.tokenizer, 'model_max_length', 'unknown')
        } 