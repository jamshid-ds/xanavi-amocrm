#!/usr/bin/env python3
"""
Structured Logging System
- File-based with daily rotation (7 days retention)
- Format: timestamp | LEVEL | module | message
"""

import os
import logging
from logging.handlers import TimedRotatingFileHandler
from pathlib import Path


def setup_logging():
    """Initialize logging. Call once at startup."""
    # Determine log directory
    if os.path.exists('/root/logs'):
        log_dir = '/root/logs'
    else:
        log_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'logs')

    Path(log_dir).mkdir(parents=True, exist_ok=True)
    log_file = os.path.join(log_dir, 'backend.log')

    formatter = logging.Formatter(
        '%(asctime)s | %(levelname)-5s | %(name)-15s | %(message)s',
        datefmt='%Y-%m-%d %H:%M:%S'
    )

    # File handler — daily rotate, keep 7 days
    file_handler = TimedRotatingFileHandler(
        log_file, when='midnight', backupCount=7, encoding='utf-8'
    )
    file_handler.setFormatter(formatter)
    file_handler.setLevel(logging.INFO)

    # Configure root logger
    root = logging.getLogger()
    root.setLevel(logging.INFO)
    root.addHandler(file_handler)

    # Suppress noisy libraries
    logging.getLogger('urllib3').setLevel(logging.WARNING)
    logging.getLogger('asyncio').setLevel(logging.WARNING)
    logging.getLogger('sqlalchemy.engine').setLevel(logging.WARNING)

    logging.getLogger('app').info(f'Logging initialized → {log_file}')


def get_logger(name: str) -> logging.Logger:
    """Get a named logger."""
    return logging.getLogger(name)
