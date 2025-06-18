import re
from typing import List, Tuple, Dict, Optional
from dataclasses import dataclass
from enum import Enum


class DiffOperation(Enum):
    """Types of diff operations."""
    ADD = "ADD"
    DELETE = "DELETE"
    MODIFY = "MODIFY"
    KEEP = "KEEP"


@dataclass
class DiffCommand:
    """Represents a single diff command."""
    operation: DiffOperation
    line_number: Optional[int] = None  # 1-indexed
    content: Optional[str] = None
    old_content: Optional[str] = None  # For MODIFY operations
    after_line: Optional[int] = None  # For ADD operations when line_number is not specified


class DiffHandler:
    """
    Handles diff operations for summary updates.
    
    This class provides functionality to parse diff commands from LLM output
    and apply them to existing summaries.
    """
    
    def __init__(self):
        """Initialize the diff handler."""
        self.diff_pattern = re.compile(
            r'(ADD|DELETE|MODIFY|KEEP)\s*(?:LINE\s*(\d+))?(?:\s*AFTER\s*LINE\s*(\d+))?\s*:\s*(.*?)(?=(?:ADD|DELETE|MODIFY|KEEP)|$)',
            re.DOTALL | re.IGNORECASE
        )
    
    def parse_diff_output(self, diff_text: str) -> List[DiffCommand]:
        """
        Parse LLM diff output into structured commands.
        
        Expected format:
        ADD AFTER LINE 2: New content to add
        DELETE LINE 3: 
        MODIFY LINE 4: Old content -> New content
        
        Args:
            diff_text: Raw diff text from LLM
            
        Returns:
            List of parsed diff commands
        """
        commands = []
        
        # Split by lines and process each command
        lines = diff_text.strip().split('\n')
        i = 0
        
        while i < len(lines):
            line = lines[i].strip()
            if not line:
                i += 1
                continue
                
            # Check for operation keywords
            if line.upper().startswith(('ADD', 'DELETE', 'MODIFY', 'KEEP')):
                # Parse the command line
                parts = line.split(':', 1)
                if len(parts) < 2:
                    i += 1
                    continue
                    
                command_part = parts[0].upper()
                content_part = parts[1].strip() if len(parts) > 1 else ""
                
                # Extract operation
                operation = None
                if 'ADD' in command_part:
                    operation = DiffOperation.ADD
                elif 'DELETE' in command_part:
                    operation = DiffOperation.DELETE
                elif 'MODIFY' in command_part:
                    operation = DiffOperation.MODIFY
                elif 'KEEP' in command_part:
                    operation = DiffOperation.KEEP
                else:
                    i += 1
                    continue
                
                # Extract line numbers
                line_match = re.search(r'LINE\s*(\d+)', command_part)
                after_match = re.search(r'AFTER\s*LINE\s*(\d+)', command_part)
                
                line_number = int(line_match.group(1)) if line_match else None
                after_line = int(after_match.group(1)) if after_match else None
                
                # Handle multi-line content
                if operation in [DiffOperation.ADD, DiffOperation.MODIFY]:
                    # Check if content continues on next lines
                    full_content = content_part
                    j = i + 1
                    while j < len(lines) and not lines[j].strip().upper().startswith(('ADD', 'DELETE', 'MODIFY', 'KEEP')):
                        full_content += '\n' + lines[j]
                        j += 1
                    i = j - 1
                    
                    if operation == DiffOperation.MODIFY:
                        # Parse old -> new format
                        if '->' in full_content:
                            old_content, new_content = full_content.split('->', 1)
                            commands.append(DiffCommand(
                                operation=operation,
                                line_number=line_number,
                                old_content=old_content.strip(),
                                content=new_content.strip()
                            ))
                        else:
                            # Treat as replacement
                            commands.append(DiffCommand(
                                operation=operation,
                                line_number=line_number,
                                content=full_content.strip()
                            ))
                    else:  # ADD
                        commands.append(DiffCommand(
                            operation=operation,
                            line_number=line_number,
                            after_line=after_line,
                            content=full_content.strip()
                        ))
                else:  # DELETE or KEEP
                    commands.append(DiffCommand(
                        operation=operation,
                        line_number=line_number,
                        content=content_part if content_part else None
                    ))
            
            i += 1
        
        return commands
    
    def apply_diff(self, original_text: str, diff_commands: List[DiffCommand]) -> str:
        """
        Apply diff commands to the original text.
        
        Args:
            original_text: The original summary text
            diff_commands: List of diff commands to apply
            
        Returns:
            Updated text after applying all diffs
        """
        # Split text into lines for easier manipulation
        lines = original_text.split('\n') if original_text else []
        
        # Sort commands by line number (in reverse for deletions/modifications)
        sorted_commands = sorted(
            diff_commands,
            key=lambda x: (x.line_number or x.after_line or 0, x.operation.value),
            reverse=True
        )
        
        # Apply each command
        for cmd in sorted_commands:
            if cmd.operation == DiffOperation.DELETE:
                if cmd.line_number and 0 < cmd.line_number <= len(lines):
                    lines.pop(cmd.line_number - 1)
                    
            elif cmd.operation == DiffOperation.MODIFY:
                if cmd.line_number and 0 < cmd.line_number <= len(lines):
                    lines[cmd.line_number - 1] = cmd.content
                    
            elif cmd.operation == DiffOperation.ADD:
                if cmd.after_line is not None:
                    # Insert after specified line
                    insert_pos = min(cmd.after_line, len(lines))
                    lines.insert(insert_pos, cmd.content)
                elif cmd.line_number is not None:
                    # Insert at specified line
                    insert_pos = min(cmd.line_number - 1, len(lines))
                    lines.insert(insert_pos, cmd.content)
                else:
                    # Append to end
                    lines.append(cmd.content)
        
        return '\n'.join(lines)
    
    def create_line_numbered_text(self, text: str) -> str:
        """
        Create a line-numbered version of the text for easier reference.
        
        Args:
            text: Original text
            
        Returns:
            Text with line numbers
        """
        lines = text.split('\n')
        numbered_lines = []
        for i, line in enumerate(lines, 1):
            numbered_lines.append(f"{i}: {line}")
        return '\n'.join(numbered_lines)
    
    def validate_diff_commands(self, original_text: str, diff_commands: List[DiffCommand]) -> List[str]:
        """
        Validate diff commands against the original text.
        
        Args:
            original_text: The original text
            diff_commands: Commands to validate
            
        Returns:
            List of validation errors (empty if all valid)
        """
        errors = []
        lines = original_text.split('\n') if original_text else []
        num_lines = len(lines)
        
        for i, cmd in enumerate(diff_commands):
            if cmd.operation in [DiffOperation.DELETE, DiffOperation.MODIFY]:
                if not cmd.line_number:
                    errors.append(f"Command {i+1}: {cmd.operation.value} requires a line number")
                elif cmd.line_number > num_lines:
                    errors.append(f"Command {i+1}: Line {cmd.line_number} exceeds text length ({num_lines} lines)")
                    
            if cmd.operation == DiffOperation.ADD:
                if cmd.after_line is not None and cmd.after_line > num_lines:
                    errors.append(f"Command {i+1}: Cannot add after line {cmd.after_line} (only {num_lines} lines)")
                    
            if cmd.operation in [DiffOperation.ADD, DiffOperation.MODIFY] and not cmd.content:
                errors.append(f"Command {i+1}: {cmd.operation.value} requires content")
        
        return errors 