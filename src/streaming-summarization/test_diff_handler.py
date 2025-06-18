#!/usr/bin/env python3
"""
Test script for the diff handler functionality.
"""

from diff_handler import DiffHandler, DiffCommand, DiffOperation


def test_diff_parsing():
    """Test parsing of diff commands."""
    print("Testing Diff Command Parsing")
    print("=" * 50)
    
    handler = DiffHandler()
    
    # Test case 1: Simple commands
    diff_text = """
ADD AFTER LINE 2: This is a new line to add
DELETE LINE 4:
MODIFY LINE 5: Old text -> New text
    """
    
    commands = handler.parse_diff_output(diff_text)
    
    print(f"Parsed {len(commands)} commands:")
    for cmd in commands:
        print(f"  - {cmd.operation.value} at line {cmd.line_number or cmd.after_line}: {cmd.content}")
    
    # Test case 2: Multi-line content
    print("\nTesting multi-line content:")
    diff_text2 = """
ADD AFTER LINE 1: This is a long addition
that spans multiple lines
and contains important information
MODIFY LINE 3: Short -> This is also a multi-line
modification that should be parsed correctly
    """
    
    commands2 = handler.parse_diff_output(diff_text2)
    for cmd in commands2:
        print(f"  - {cmd.operation.value}: {repr(cmd.content)}")


def test_diff_application():
    """Test applying diff commands to text."""
    print("\n\nTesting Diff Application")
    print("=" * 50)
    
    handler = DiffHandler()
    
    # Original text
    original = """Line 1: Introduction to machine learning
Line 2: Supervised learning basics
Line 3: Classification tasks
Line 4: Regression analysis
Line 5: Model evaluation"""
    
    print("Original text:")
    print(original)
    print("\nApplying diffs...")
    
    # Create diff commands
    diff_text = """
ADD AFTER LINE 2: Line 2.5: Unsupervised learning overview
DELETE LINE 4:
MODIFY LINE 5: Model evaluation -> Model evaluation and metrics
    """
    
    commands = handler.parse_diff_output(diff_text)
    updated = handler.apply_diff(original, commands)
    
    print("\nUpdated text:")
    print(updated)
    
    # Show line-numbered version
    print("\nLine-numbered version:")
    print(handler.create_line_numbered_text(updated))


def test_validation():
    """Test diff command validation."""
    print("\n\nTesting Diff Validation")
    print("=" * 50)
    
    handler = DiffHandler()
    
    original = "Line 1\nLine 2\nLine 3"
    
    # Invalid commands
    diff_text = """
DELETE LINE 10:
MODIFY LINE 5: Missing content
ADD AFTER LINE 10: Out of bounds
    """
    
    commands = handler.parse_diff_output(diff_text)
    errors = handler.validate_diff_commands(original, commands)
    
    print(f"Found {len(errors)} validation errors:")
    for error in errors:
        print(f"  - {error}")


def test_complex_scenario():
    """Test a complex real-world scenario."""
    print("\n\nTesting Complex Scenario")
    print("=" * 50)
    
    handler = DiffHandler()
    
    # Simulate a growing summary
    summary = """Machine learning fundamentals covered.
Supervised learning uses labeled data.
Common algorithms include SVM and decision trees."""
    
    print("Initial summary:")
    print(handler.create_line_numbered_text(summary))
    
    # First update
    print("\n--- Update 1: Add neural networks ---")
    diff1 = """
ADD AFTER LINE 3: Neural networks are powerful for complex patterns.
MODIFY LINE 2: Supervised learning uses labeled data. -> Supervised learning uses labeled data for training models.
    """
    
    commands1 = handler.parse_diff_output(diff1)
    summary = handler.apply_diff(summary, commands1)
    print(handler.create_line_numbered_text(summary))
    
    # Second update
    print("\n--- Update 2: Add deep learning ---")
    diff2 = """
ADD AFTER LINE 4: Deep learning uses multiple neural network layers.
ADD AFTER LINE 5: CNNs excel at image recognition tasks.
    """
    
    commands2 = handler.parse_diff_output(diff2)
    summary = handler.apply_diff(summary, commands2)
    print(handler.create_line_numbered_text(summary))


if __name__ == "__main__":
    test_diff_parsing()
    test_diff_application()
    test_validation()
    test_complex_scenario()
    
    print("\nAll tests completed.") 