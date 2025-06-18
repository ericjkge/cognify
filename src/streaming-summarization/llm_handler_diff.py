import torch
from transformers import AutoTokenizer, AutoModelForCausalLM
from typing import Optional, Tuple
import logging

from diff_handler import DiffHandler, DiffCommand

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class LLMHandlerDiff:
    """
    Enhanced LLM handler that generates diff commands for summary updates.
    
    Instead of regenerating the entire summary, this handler instructs the LLM
    to output only the changes needed to update the existing summary.
    """
    
    def __init__(self, model_path: str = "models/Qwen3-4B", device: Optional[str] = None):
        """
        Initialize the diff-based LLM handler.
        
        Args:
            model_path: Path to the pre-trained model
            device: Device to run the model on. If None, auto-detects.
        """
        self.model_path = model_path
        self.device = device or ("cuda" if torch.cuda.is_available() else "cpu")
        self.diff_handler = DiffHandler()
        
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
    
    def create_diff_prompt(self, previous_summary: str, new_chunk: str) -> str:
        """
        Create a prompt for generating diff commands.
        
        Args:
            previous_summary: The current summary state
            new_chunk: New transcript chunk to incorporate
            
        Returns:
            Formatted prompt for the LLM
        """
        
        if not previous_summary.strip():
            # First chunk - create initial summary
            system_message = """You are a real-time lecture summarizer. Create a concise summary of the following lecture transcript chunk. 
Focus only on the key points actually mentioned in the transcript. Do not add information not present in the text.

Since this is the first chunk, output the summary as ADD commands:
ADD AFTER LINE 0: First line of summary
ADD AFTER LINE 1: Second line of summary
etc.

Each line should be a complete thought or point. Keep lines concise."""
            
            user_message = f"Create a summary of this transcript chunk:\n\n{new_chunk}"
        else:
            # Update existing summary with diff commands
            numbered_summary = self.diff_handler.create_line_numbered_text(previous_summary)
            
            system_message = """You are a real-time lecture summarizer. Your task is to update the existing summary using diff commands based on new transcript information.

You can use these commands:
- ADD AFTER LINE X: New content to add after line X
- DELETE LINE X: Remove line X
- MODIFY LINE X: Old content -> New content

Rules:
1. Only make changes necessary to incorporate NEW information from the transcript
2. Preserve existing summary structure when possible
3. Don't repeat information already in the summary
4. Keep modifications minimal and focused
5. Each line should be a complete thought
6. Output ONLY the diff commands, no explanations

Example output:
ADD AFTER LINE 2: The professor explained gradient descent optimization
MODIFY LINE 4: Basic concepts were introduced -> Basic concepts including backpropagation were introduced
DELETE LINE 5: """
            
            user_message = f"""Current Summary (with line numbers):
{numbered_summary}

New Transcript Chunk:
{new_chunk}

Generate diff commands to update the summary:"""
        
        messages = [
            {"role": "system", "content": system_message},
            {"role": "user", "content": user_message},
        ]
        
        # Try to use chat template, but fall back to simple format if not available
        try:
            prompt = self.tokenizer.apply_chat_template(messages, tokenize=False)
        except:
            # Fallback to simple prompt format
            prompt = f"{system_message}\n\n{user_message}\n\nResponse:"
        return prompt
    
    def generate_diff_commands(self, prompt: str, max_new_tokens: int = 512, temperature: float = 0.7) -> str:
        """
        Generate diff commands using the LLM.
        
        Args:
            prompt: The formatted prompt for the LLM
            max_new_tokens: Maximum number of new tokens to generate
            temperature: Sampling temperature for generation
            
        Returns:
            Generated diff commands as text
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
            
            # Decode the full response
            full_response = self.tokenizer.decode(outputs[0], skip_special_tokens=True)
            
            # Extract only the generated part (after the prompt)
            prompt_decoded = self.tokenizer.decode(inputs['input_ids'][0], skip_special_tokens=True)
            
            # Find where the prompt ends and response begins
            if prompt_decoded in full_response:
                diff_text = full_response[len(prompt_decoded):].strip()
            else:
                # Fallback: try to find common patterns
                # Look for the response after common markers
                markers = ["Generate diff commands to update the summary:", "assistant", "Assistant:", "Response:", "Output:", "Summary:"]
                diff_text = full_response
                
                for marker in markers:
                    if marker in full_response:
                        parts = full_response.split(marker, 1)
                        if len(parts) > 1:
                            diff_text = parts[1].strip()
                            break
                
                # If still no luck, log for debugging
                if diff_text == full_response:
                    logger.debug(f"Could not extract response. Full output: {full_response[:200]}...")
                    # As last resort, assume everything after first newline is response
                    lines = full_response.split('\n')
                    if len(lines) > 1:
                        diff_text = '\n'.join(lines[1:]).strip()
            
            return diff_text.strip()
            
        except Exception as e:
            logger.error(f"Failed to generate diff commands: {e}")
            logger.error(f"Error details: {str(e)}")
            return ""
    
    def update_summary_with_diff(self, previous_summary: str, new_chunk: str, 
                                max_new_tokens: int = 512) -> Tuple[str, str]:
        """
        High-level method to update summary using diff commands.
        
        Args:
            previous_summary: Current summary state
            new_chunk: New transcript chunk to incorporate
            max_new_tokens: Maximum new tokens to generate
            
        Returns:
            Tuple of (updated_summary, diff_commands_text)
        """
        # Generate diff prompt
        prompt = self.create_diff_prompt(previous_summary, new_chunk)
        
        # Generate diff commands
        diff_text = self.generate_diff_commands(prompt, max_new_tokens)
        
        # Parse diff commands
        diff_commands = self.diff_handler.parse_diff_output(diff_text)
        
        # If no valid diff commands were parsed, generate a simple ADD command
        if not diff_commands and diff_text:
            # Try to use the raw text as a summary addition
            logger.warning("No valid diff commands found, attempting to add as new content")
            if not previous_summary:
                # First chunk - add as initial content
                updated_summary = diff_text
                diff_text = f"ADD AFTER LINE 0: {diff_text}"
            else:
                # Add to existing summary
                updated_summary = previous_summary + "\n" + diff_text
                lines = previous_summary.split('\n')
                diff_text = f"ADD AFTER LINE {len(lines)}: {diff_text}"
        else:
            # Validate commands
            errors = self.diff_handler.validate_diff_commands(previous_summary, diff_commands)
            if errors:
                logger.warning(f"Diff validation errors: {errors}")
            
            # Apply diff to get updated summary
            try:
                updated_summary = self.diff_handler.apply_diff(previous_summary, diff_commands)
            except Exception as e:
                logger.error(f"Failed to apply diff: {e}")
                updated_summary = previous_summary
        
        return updated_summary, diff_text
    
    def get_model_info(self) -> dict:
        """Get information about the loaded model."""
        return {
            "model_path": self.model_path,
            "device": self.device,
            "vocab_size": self.tokenizer.vocab_size,
            "model_max_length": getattr(self.tokenizer, 'model_max_length', 'unknown'),
            "mode": "diff-based"
        } 