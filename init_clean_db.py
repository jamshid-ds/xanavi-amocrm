#!/usr/bin/env python3
"""
Initialize clean main.db with proper structure and 9 dynamic columns
"""

import sqlite3
import json
from datetime import datetime

DB_PATH = "main.db"

def init_clean_database():
    """Initialize fresh database with all tables and 9 columns"""

    # Remove old db if exists
    import os
    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)
        print(f"🗑️  Removed old {DB_PATH}")

    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    print("=" * 60)
    print("🚀 Creating fresh database structure")
    print("=" * 60)

    # 1. Calls table - minimal static fields
    cursor.execute("""
        CREATE TABLE calls (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            amocrm_lead_id TEXT,
            created_at INTEGER,
            call_created_at INTEGER,
            audio_url TEXT,
            transcription TEXT,
            phone_number TEXT,
            UNIQUE(amocrm_lead_id, call_created_at)
        )
    """)
    print("✅ Created table: calls")

    # 2. Dynamic columns table
    cursor.execute("""
        CREATE TABLE dynamic_columns (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            column_name TEXT UNIQUE NOT NULL,
            title TEXT NOT NULL,
            description TEXT NOT NULL,
            data_type TEXT NOT NULL,
            list_options TEXT,
            is_active BOOLEAN DEFAULT 1,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)
    print("✅ Created table: dynamic_columns")

    # 3. Dynamic column values table
    cursor.execute("""
        CREATE TABLE dynamic_column_values (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            call_id INTEGER NOT NULL,
            column_id INTEGER NOT NULL,
            value TEXT,
            confidence REAL,
            FOREIGN KEY (call_id) REFERENCES calls(id) ON DELETE CASCADE,
            FOREIGN KEY (column_id) REFERENCES dynamic_columns(id) ON DELETE CASCADE,
            UNIQUE(call_id, column_id)
        )
    """)
    print("✅ Created table: dynamic_column_values")

    # 4. Analysis tasks table
    cursor.execute("""
        CREATE TABLE analysis_tasks (
            id TEXT PRIMARY KEY,
            column_id INTEGER NOT NULL,
            task_type TEXT NOT NULL,
            status TEXT DEFAULT 'pending',
            progress INTEGER DEFAULT 0,
            total_items INTEGER DEFAULT 0,
            processed_items INTEGER DEFAULT 0,
            result TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            completed_at TIMESTAMP,
            FOREIGN KEY (column_id) REFERENCES dynamic_columns(id) ON DELETE CASCADE
        )
    """)
    print("✅ Created table: analysis_tasks")

    # 5. Insert 9 dynamic columns
    columns = [
        {
            'column_name': 'brand',
            'title': 'Бренд',
            'description': 'Марка автомобиля клиента (например: Toyota, BYD, Mercedes)',
            'data_type': 'text'
        },
        {
            'column_name': 'model',
            'title': 'Модель',
            'description': 'Модель автомобиля клиента (например: Camry, Champion, E-Class)',
            'data_type': 'text'
        },
        {
            'column_name': 'year',
            'title': 'Год выпуска',
            'description': 'Год выпуска автомобиля клиента (например: 2024, 2023)',
            'data_type': 'number'
        },
        {
            'column_name': 'service_type',
            'title': 'Тип услуги',
            'description': 'Какая услуга или сервис нужен клиенту (ремонт, консультация, ТО, диагностика)',
            'data_type': 'text'
        },
        {
            'column_name': 'urgency',
            'title': 'Срочность',
            'description': 'Насколько срочно клиенту нужна услуга',
            'data_type': 'list',
            'list_options': json.dumps(['не срочно', 'средняя', 'срочно', 'очень срочно'])
        },
        {
            'column_name': 'location',
            'title': 'Локация',
            'description': 'Откуда клиент звонит или где находится (город, район)',
            'data_type': 'text'
        },
        {
            'column_name': 'arrival_time',
            'title': 'Время прибытия',
            'description': 'Когда клиент планирует приехать или приедет (сегодня, завтра, через час)',
            'data_type': 'text'
        },
        {
            'column_name': 'contact_request',
            'title': 'Запрос контакта',
            'description': 'Просил ли клиент контактные данные, адрес или локацию сервиса',
            'data_type': 'boolean'
        },
        {
            'column_name': 'summary',
            'title': 'Резюме',
            'description': 'Краткое резюме разговора в 1-2 предложения (суть проблемы клиента)',
            'data_type': 'text'
        }
    ]

    print("\n📋 Inserting 9 dynamic columns:")
    for col in columns:
        cursor.execute("""
            INSERT INTO dynamic_columns (column_name, title, description, data_type, list_options, is_active)
            VALUES (?, ?, ?, ?, ?, 1)
        """, (
            col['column_name'],
            col['title'],
            col['description'],
            col['data_type'],
            col.get('list_options')
        ))
        print(f"  ✓ {col['title']} ({col['column_name']}) - {col['data_type']}")

    conn.commit()

    # Verify
    cursor.execute("SELECT COUNT(*) FROM dynamic_columns WHERE is_active = 1")
    count = cursor.fetchone()[0]

    conn.close()

    print("\n" + "=" * 60)
    print(f"✅ Database initialized successfully!")
    print(f"✅ Total active columns: {count}")
    print(f"✅ Database: {DB_PATH}")
    print("=" * 60)

if __name__ == "__main__":
    init_clean_database()
