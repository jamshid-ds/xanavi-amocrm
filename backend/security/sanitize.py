"""
Input Sanitization Module

Provides SQL injection protection through:
1. Pattern-based sanitization (removes dangerous SQL constructs)
2. Whitelist validation for table/column names
3. Safe query building helpers

Usage:
    from backend.security import sanitize_input, validate_table_name

    # Sanitize user input before using in queries
    clean_value = sanitize_input(user_input)

    # Validate table names for dynamic queries
    table = validate_table_name(requested_table)
"""

import re
import logging
from typing import Optional, List, Tuple, Any

logger = logging.getLogger(__name__)


# =============================================================================
# SQL Injection Patterns (adapted from JavaScript implementation)
# =============================================================================

SQL_INJECTION_PATTERNS = [
    # SQL keywords that shouldn't appear in user input
    re.compile(
        r'\b(SELECT|INSERT|UPDATE|DELETE|DROP|UNION|ALTER|CREATE|TRUNCATE|EXEC|EXECUTE)\b',
        re.IGNORECASE
    ),
    # SQL comments and statement terminators
    re.compile(r'(--|/\*|\*/|;)'),
    # Quotes (potential string escaping attacks)
    re.compile(r"['\"`]"),
    # Hex-encoded characters
    re.compile(r'(\\x[0-9a-fA-F]{2})'),
    # Tautology attacks: OR 1=1, AND 1=1
    re.compile(r'\b(OR|AND)\b\s+\d+\s*=\s*\d+', re.IGNORECASE),
    # String tautology: OR 'a'='a', AND "x"="x"
    re.compile(r"\b(OR|AND)\b\s+['\"]?\w+['\"]?\s*=\s*['\"]?\w+['\"]?", re.IGNORECASE),
]


# =============================================================================
# Table/Column Whitelists
# =============================================================================

ALLOWED_TABLE_NAMES = {
    # Core tables
    'users',
    'calls',
    'dynamic_columns',
    'dynamic_column_values',
    'analysis_tasks',
    'call_quality_scores',

    # Documents/RAG
    'documents',
    'column_documents',

    # AI Chat
    'user_ai_config',
    'chat_conversations',
    'chat_messages',

    # Bot Builder
    'bots',
    'bot_flows',
    'bot_knowledge_bases',
    'bot_knowledge_documents',
    'bot_conversations',
    'bot_messages',
    'bot_memory',

    # Instagram
    'instagram_chats',
    'instagram_sessions',
    'instagram_bot_users',
    'instagram_graph_config',

    # Objections
    'objection_categories',
    'objection_instances',

    # Payments/Billing
    'orders',
    'payment_transactions',
    'analysis_rules',
    'usage_logs',
    'invoices',
}

# Pattern for valid column names (alphanumeric + underscore, starts with letter/_)
VALID_COLUMN_PATTERN = re.compile(r'^[a-zA-Z_][a-zA-Z0-9_]*$')

# SQL reserved words that cannot be used as column names
SQL_RESERVED_WORDS = {
    'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'DROP', 'TABLE', 'FROM', 'WHERE',
    'AND', 'OR', 'NOT', 'NULL', 'TRUE', 'FALSE', 'ORDER', 'BY', 'GROUP',
    'HAVING', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'OUTER', 'ON', 'AS', 'IN',
    'BETWEEN', 'LIKE', 'LIMIT', 'OFFSET', 'CREATE', 'ALTER', 'INDEX', 'PRIMARY',
    'FOREIGN', 'KEY', 'REFERENCES', 'CONSTRAINT', 'UNIQUE', 'CHECK', 'DEFAULT',
}


# =============================================================================
# Sanitization Functions
# =============================================================================

def sanitize_input(
    value: Optional[str],
    max_length: int = 10000,
    strip_whitespace: bool = True
) -> str:
    """
    Sanitize user input to prevent SQL injection attacks.

    This function removes potentially dangerous SQL constructs from user input.
    It should be used as an additional layer of protection alongside
    parameterized queries (which are the primary defense).

    Args:
        value: The input string to sanitize
        max_length: Maximum allowed length (default 10000)
        strip_whitespace: Whether to normalize whitespace (default True)

    Returns:
        Sanitized string with dangerous patterns removed

    Examples:
        >>> sanitize_input("Hello; DROP TABLE users;--")
        'Hello  TABLE users'
        >>> sanitize_input("Normal text with 'quotes'")
        'Normal text with quotes'
        >>> sanitize_input(None)
        ''
    """
    if value is None:
        return ""

    if not isinstance(value, str):
        value = str(value)

    # Truncate if too long
    if len(value) > max_length:
        value = value[:max_length]
        logger.warning(f"Input truncated to {max_length} characters")

    result = value

    # Apply all sanitization patterns
    for pattern in SQL_INJECTION_PATTERNS:
        matches = pattern.findall(result)
        if matches:
            logger.warning(f"SQL injection pattern detected and removed: {matches}")
            result = pattern.sub('', result)

    # Remove null bytes (can cause issues in C-based libraries)
    result = result.replace('\x00', '')

    # Normalize whitespace if requested
    if strip_whitespace:
        result = ' '.join(result.split())

    return result.strip()


def validate_table_name(table_name: str) -> str:
    """
    Validate and return a safe table name from whitelist.

    Args:
        table_name: The table name to validate

    Returns:
        The validated table name (lowercase)

    Raises:
        ValueError: If table name is not in whitelist

    Example:
        >>> validate_table_name("users")
        'users'
        >>> validate_table_name("USERS")
        'users'
        >>> validate_table_name("malicious_table")
        ValueError: Invalid table name: malicious_table
    """
    if not table_name:
        raise ValueError("Table name cannot be empty")

    clean_name = table_name.lower().strip()

    if clean_name not in ALLOWED_TABLE_NAMES:
        logger.error(f"Invalid table name attempted: {table_name}")
        raise ValueError(f"Invalid table name: {table_name}")

    return clean_name


def validate_column_name(column_name: str) -> str:
    """
    Validate and return a safe column name.

    Args:
        column_name: The column name to validate

    Returns:
        The validated column name

    Raises:
        ValueError: If column name is invalid or reserved

    Example:
        >>> validate_column_name("user_name")
        'user_name'
        >>> validate_column_name("SELECT")
        ValueError: Reserved word cannot be used as column name: SELECT
    """
    if not column_name:
        raise ValueError("Column name cannot be empty")

    clean_name = column_name.strip()

    # Check pattern (alphanumeric + underscore, starts with letter/_)
    if not VALID_COLUMN_PATTERN.match(clean_name):
        logger.error(f"Invalid column name pattern: {column_name}")
        raise ValueError(f"Invalid column name: {column_name}")

    # Check for SQL reserved words
    if clean_name.upper() in SQL_RESERVED_WORDS:
        logger.error(f"Reserved word used as column name: {column_name}")
        raise ValueError(f"Reserved word cannot be used as column name: {column_name}")

    return clean_name


def validate_column_names(column_names: List[str]) -> List[str]:
    """
    Validate a list of column names.

    Args:
        column_names: List of column names to validate

    Returns:
        List of validated column names

    Raises:
        ValueError: If any column name is invalid
    """
    return [validate_column_name(name) for name in column_names]


# =============================================================================
# Safe Query Building Helpers
# =============================================================================

ALLOWED_OPERATORS = {
    '=', '!=', '<>', '<', '>', '<=', '>=',
    'IN', 'NOT IN',
    'LIKE', 'ILIKE', 'NOT LIKE',
    'IS NULL', 'IS NOT NULL',
    'BETWEEN',
}


def build_safe_where_clause(
    conditions: List[Tuple[str, str, Any]],
    table_alias: str = "",
    param_style: str = "numbered"
) -> Tuple[str, List[Any]]:
    """
    Build a safe WHERE clause with parameterized queries.

    Args:
        conditions: List of (column, operator, value) tuples
        table_alias: Optional table alias prefix (e.g., 'u' for 'u.column_name')
        param_style: 'numbered' ($1, $2) for PostgreSQL, 'qmark' (?) for SQLite

    Returns:
        Tuple of (where_clause_string, params_list)

    Example:
        >>> build_safe_where_clause([
        ...     ('user_id', '=', 5),
        ...     ('status', 'IN', ['active', 'pending']),
        ...     ('deleted_at', 'IS NULL', None)
        ... ], table_alias='u')
        ('u.user_id = $1 AND u.status IN ($2, $3) AND u.deleted_at IS NULL', [5, 'active', 'pending'])

    Raises:
        ValueError: If invalid column name or operator
    """
    clauses = []
    params = []
    param_index = 1

    prefix = f"{table_alias}." if table_alias else ""

    for column, operator, value in conditions:
        # Validate column name
        clean_column = validate_column_name(column)

        # Validate operator
        op_upper = operator.upper().strip()
        if op_upper not in ALLOWED_OPERATORS:
            raise ValueError(f"Invalid operator: {operator}")

        if op_upper in ('IS NULL', 'IS NOT NULL'):
            # No parameter needed
            clauses.append(f"{prefix}{clean_column} {op_upper}")

        elif op_upper in ('IN', 'NOT IN'):
            # Handle list values
            if not isinstance(value, (list, tuple)):
                value = [value]

            if param_style == "numbered":
                placeholders = ', '.join(f'${param_index + i}' for i in range(len(value)))
            else:
                placeholders = ', '.join('?' for _ in value)

            clauses.append(f"{prefix}{clean_column} {op_upper} ({placeholders})")
            params.extend(value)
            param_index += len(value)

        elif op_upper == 'BETWEEN':
            # Expect value to be (low, high) tuple
            if not isinstance(value, (list, tuple)) or len(value) != 2:
                raise ValueError("BETWEEN requires (low, high) tuple")

            if param_style == "numbered":
                clauses.append(f"{prefix}{clean_column} BETWEEN ${param_index} AND ${param_index + 1}")
            else:
                clauses.append(f"{prefix}{clean_column} BETWEEN ? AND ?")

            params.extend(value)
            param_index += 2

        else:
            # Standard comparison operator
            if param_style == "numbered":
                clauses.append(f"{prefix}{clean_column} {op_upper} ${param_index}")
            else:
                clauses.append(f"{prefix}{clean_column} {op_upper} ?")

            params.append(value)
            param_index += 1

    where_clause = " AND ".join(clauses) if clauses else "1=1"
    return where_clause, params


def escape_like_pattern(value: str) -> str:
    """
    Escape special characters in LIKE patterns.

    Args:
        value: The value to escape

    Returns:
        Escaped value safe for LIKE queries

    Example:
        >>> escape_like_pattern("50%_discount")
        '50\\%\\_discount'
    """
    # Escape special LIKE characters
    value = value.replace('\\', '\\\\')
    value = value.replace('%', '\\%')
    value = value.replace('_', '\\_')
    return value
