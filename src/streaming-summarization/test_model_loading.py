#!/usr/bin/env python3
"""
Minimal test to check if the Qwen model loads and generates properly.
"""

import torch
from transformers import AutoTokenizer, AutoModelForCausalLM

def test_model_loading():
    """Test basic model loading and generation."""
    print("Testing Qwen3-4B Model Loading")
    print("=" * 50)
    
    model_path = "models/Qwen3-4B"
    device = "cuda" if torch.cuda.is_available() else "cpu"
    
    print(f"Model path: {model_path}")
    print(f"Device: {device}")
    
    # Load tokenizer
    print("\n1. Loading tokenizer...")
    try:
        tokenizer = AutoTokenizer.from_pretrained(model_path)
        if tokenizer.pad_token is None:
            tokenizer.pad_token = tokenizer.eos_token
        print("Tokenizer loaded successfully")
    except Exception as e:
        print(f"Failed to load tokenizer: {e}")
        return
    
    # Load model
    print("\n2. Loading model...")
    try:
        model = AutoModelForCausalLM.from_pretrained(
            model_path,
            torch_dtype=torch.bfloat16,
            device_map="auto" if device == "cuda" else None,
            trust_remote_code=True
        )
        if device == "cpu":
            model = model.to(device)
        model.eval()
        print("Model loaded successfully")
    except Exception as e:
        print(f"Failed to load model: {e}")
        return
    
    # Test generation
    print("\n3. Testing generation...")
    test_prompt = "Summarize: Machine learning is a subset of artificial intelligence."
    
    try:
        inputs = tokenizer(test_prompt, return_tensors="pt", truncation=True)
        inputs = {k: v.to(device) for k, v in inputs.items()}
        
        with torch.no_grad():
            outputs = model.generate(
                **inputs,
                max_new_tokens=50,
                temperature=0.7,
                do_sample=True,
                pad_token_id=tokenizer.eos_token_id,
                eos_token_id=tokenizer.eos_token_id,
            )
        
        response = tokenizer.decode(outputs[0], skip_special_tokens=True)
        print(f"Generation successful")
        print(f"Input: {test_prompt}")
        print(f"Output: {response}")
        
        # Extract just the generated part
        if test_prompt in response:
            generated = response[len(test_prompt):].strip()
            print(f"Generated text: {generated}")
        
    except Exception as e:
        print(f"Failed to generate: {e}")
        import traceback
        traceback.print_exc()
    
    print("\n4. Testing chat template...")
    try:
        messages = [
            {"role": "system", "content": "You are a helpful assistant."},
            {"role": "user", "content": "Hello"},
        ]
        chat_prompt = tokenizer.apply_chat_template(messages, tokenize=False)
        print("Chat template works")
        print(f"Template output preview: {chat_prompt[:100]}...")
    except Exception as e:
        print(f"Chat template not available: {e}")
        print("Will use fallback format")


if __name__ == "__main__":
    test_model_loading() 