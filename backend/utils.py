#!/usr/bin/env python3
"""
Utility functions for icon and color generation
"""

import hashlib
import re
from typing import Dict

# Icon mapping based on keywords
ICON_MAP: Dict[str, str] = {
    # Money/Financial
    r'(price|summa|cost|narx|tolov|payment|цена|стоимость)': 'solar:dollar-outline',
    r'(card|karta|карта)': 'solar:card-outline',

    # Status/State
    r'(status|holat|статус)': 'solar:flag-outline',
    r'(done|bajarildi|complete|готов)': 'solar:check-circle-outline',
    r'(urgent|срочн|shoshilinch)': 'solar:danger-outline',

    # People
    r'(user|foydalanuvchi|client|mijoz|клиент|пользователь)': 'solar:user-outline',
    r'(manager|menejer|operator|менеджер|оператор)': 'solar:user-id-outline',
    r'(contact|kontakt|контакт)': 'solar:users-group-rounded-outline',

    # Time/Date
    r'(date|sana|vaqt|time|дата|время)': 'solar:calendar-outline',
    r'(deadline|muddat|срок)': 'solar:alarm-outline',
    r'(arrival|kelish|прибытие)': 'solar:clock-circle-outline',

    # Communication
    r'(phone|telefon|телефон)': 'solar:phone-outline',
    r'(email|pochta|почта)': 'solar:letter-outline',
    r'(comment|izoh|комментарий)': 'solar:chat-line-outline',
    r'(message|xabar|сообщение)': 'solar:chat-round-dots-outline',

    # Location
    r'(address|manzil|location|адрес|локация)': 'solar:map-point-outline',
    r'(city|shahar|город)': 'solar:city-outline',

    # Documents
    r'(file|fayl|document|файл|документ)': 'solar:document-outline',
    r'(contract|shartnoma|договор)': 'solar:document-text-outline',

    # Business
    r'(product|mahsulot|товар)': 'solar:cart-outline',
    r'(order|buyurtma|заказ)': 'solar:bag-outline',
    r'(company|kompaniya|компания)': 'solar:buildings-outline',

    # Auto/Car
    r'(brand|marka|бренд)': 'solar:star-outline',
    r'(model|модель)': 'solar:widget-outline',
    r'(year|yil|год)': 'solar:calendar-mark-outline',
    r'(service|xizmat|услуга)': 'solar:settings-outline',

    # Numbers/Stats
    r'(count|soni|amount|количество)': 'solar:hashtag-outline',
    r'(rating|baho|рейтинг)': 'solar:star-outline',
    r'(percent|foiz|процент)': 'solar:chart-outline',

    # Boolean/Decision
    r'(decide|qaror|решение)': 'solar:check-square-outline',
    r'(request|so\'rov|запрос)': 'solar:inbox-line-outline',
}

# Generic fallback icons
GENERIC_ICONS = [
    'solar:widget-outline',
    'solar:tag-outline',
    'solar:list-outline',
    'solar:notes-outline',
    'solar:clipboard-outline',
    'solar:bookmark-outline',
    'solar:shield-outline',
    'solar:layers-outline',
]


def generate_icon_for_column(column_name: str, column_type: str = None, existing_icons: list = None) -> str:
    """
    Generate icon based on column name and type, ensuring uniqueness

    Args:
        column_name: Name of the column
        column_type: Type of column (text, number, boolean, list, date)
        existing_icons: List of already used icons for this user

    Returns:
        Icon name (e.g., "solar:user-outline")
    """
    existing_icons = existing_icons or []
    name_lower = column_name.lower()

    # Check each pattern
    for pattern, icon in ICON_MAP.items():
        if re.search(pattern, name_lower):
            if icon not in existing_icons:
                return icon

    # Type-based fallback
    if column_type:
        type_icons = {
            'number': 'solar:hashtag-outline',
            'boolean': 'solar:check-square-outline',
            'list': 'solar:list-outline',
            'date': 'solar:calendar-outline',
        }
        if column_type in type_icons and type_icons[column_type] not in existing_icons:
            return type_icons[column_type]

    # Generic icons fallback - pick first unused
    for icon in GENERIC_ICONS:
        if icon not in existing_icons:
            return icon

    # If all generic icons are used, use hash-based selection from all available icons
    all_icons = list(set(ICON_MAP.values())) + GENERIC_ICONS
    available_icons = [icon for icon in all_icons if icon not in existing_icons]

    if available_icons:
        hash_val = int(hashlib.md5(column_name.encode()).hexdigest(), 16)
        return available_icons[hash_val % len(available_icons)]

    # Last resort: use hash-based from generic icons (allow duplicates)
    hash_val = int(hashlib.md5(column_name.encode()).hexdigest(), 16)
    return GENERIC_ICONS[hash_val % len(GENERIC_ICONS)]


def generate_color_for_column(column_name: str) -> str:
    """
    Generate consistent color based on column name

    Args:
        column_name: Name of the column

    Returns:
        Hex color (e.g., "#3b82f6")
    """
    # Color palette - professional and accessible
    colors = [
        '#3b82f6',  # Blue
        '#10b981',  # Green
        '#f59e0b',  # Orange
        '#8b5cf6',  # Purple
        '#ef4444',  # Red
        '#06b6d4',  # Cyan
        '#f97316',  # Orange-red
        '#84cc16',  # Lime
        '#ec4899',  # Pink
        '#6366f1',  # Indigo
        '#14b8a6',  # Teal
        '#f43f5e',  # Rose
    ]

    # Hash-based selection for consistency
    hash_val = int(hashlib.md5(column_name.encode()).hexdigest(), 16)
    return colors[hash_val % len(colors)]


def get_existing_icons(user_id: int) -> list:
    """
    Get list of already used icons for a user

    Args:
        user_id: User ID

    Returns:
        List of icon names
    """
    from backend.db import get_async_db
    from backend.db.models.dynamic_column import DynamicColumn
    from sqlalchemy import select
    import asyncio

    async def _fetch():
        async with get_async_db() as session:
            result = await session.execute(
                select(DynamicColumn.icon).distinct()
                .where(
                    DynamicColumn.user_id == user_id,
                    DynamicColumn.icon.isnot(None)
                )
            )
            return [row[0] for row in result.all()]

    try:
        loop = asyncio.get_running_loop()
        # If in async context, can't use asyncio.run — use sync fallback
        if loop.is_running():
            # Return empty — caller should use async version
            return []
    except RuntimeError:
        pass
    return asyncio.run(_fetch())


async def generate_icon_with_gemini(column_name: str, column_type: str, description: str, existing_icons: list = None) -> str:
    """
    Generate icon using Gemini AI (optional advanced method)

    Args:
        column_name: Name of the column
        column_type: Type of column
        description: Column description
        existing_icons: List of already used icons

    Returns:
        Icon name (e.g., "solar:user-outline")
    """
    try:
        from google.genai import types as genai_types
        from backend.gemini_client import get_gemini_client

        existing_icons = existing_icons or []

        # Get Gemini client
        client = get_gemini_client()

        # Format existing icons for prompt
        existing_icons_str = ", ".join(existing_icons) if existing_icons else "none"

        prompt = f"""
You are a creative icon selector. Based on the column information below, suggest ONE unique icon from Solar Icons set.

Column Information:
- Name: {column_name}
- Type: {column_type}
- Purpose: {description}

CRITICAL RULES:
1. DO NOT suggest any of these already-used icons: {existing_icons_str}
2. Choose an icon that best represents the PURPOSE and MEANING of this field
3. Be creative and think about what visual metaphor fits this data best

Available Solar Icons (examples):
- Money/Financial: solar:dollar-outline, solar:card-outline, solar:wallet-outline, solar:ruble-outline
- People: solar:user-outline, solar:user-id-outline, solar:users-group-rounded-outline, solar:user-speak-outline
- Time/Date: solar:calendar-outline, solar:alarm-outline, solar:clock-circle-outline, solar:history-outline
- Communication: solar:phone-outline, solar:chat-line-outline, solar:letter-outline, solar:inbox-outline
- Documents: solar:document-outline, solar:document-text-outline, solar:clipboard-outline, solar:notes-outline
- Status: solar:flag-outline, solar:check-circle-outline, solar:danger-outline, solar:shield-check-outline
- Location: solar:map-point-outline, solar:city-outline, solar:home-outline, solar:shop-outline
- Business: solar:cart-outline, solar:bag-outline, solar:buildings-outline, solar:chart-outline
- Rating: solar:star-outline, solar:like-outline, solar:dislike-outline, solar:medal-star-outline
- Actions: solar:add-circle-outline, solar:refresh-outline, solar:settings-outline, solar:filter-outline
- Generic: solar:widget-outline, solar:tag-outline, solar:list-outline, solar:book-outline

Think creatively about what icon best represents: {description[:150]}

Return ONLY the icon name in format "solar:name-outline", nothing else. Be unique and avoid the used icons!
        """

        # Call Gemini with new SDK
        response = client.models.generate_content(
            model='gemini-2.5-flash',
            contents=prompt,
            config=genai_types.GenerateContentConfig(
                temperature=1.2,  # Higher temperature = more randomness/creativity
                top_p=0.95,
                top_k=40,
            )
        )
        icon_name = response.text.strip().replace('"', '').replace("'", "")

        # Validate icon name format and uniqueness
        if icon_name.startswith('solar:') and '-outline' in icon_name and icon_name not in existing_icons:
            return icon_name
        else:
            return generate_icon_for_column(column_name, column_type, existing_icons)

    except Exception as e:
        print(f"Error generating icon with Gemini: {e}")
        return generate_icon_for_column(column_name, column_type, existing_icons)
