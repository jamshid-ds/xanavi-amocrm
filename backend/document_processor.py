#!/usr/bin/env python3
"""
Document Processing Service - RAG Feature
- Extract text from PDF, DOCX, images
- OCR for images (Tesseract)
- Text chunking
- Generate embeddings (Gemini)
- Store in VectorDB
"""

import os
import re
import asyncio
from typing import List, Dict, Optional
from datetime import datetime

# Text extraction
try:
    from PyPDF2 import PdfReader
except ImportError:
    PdfReader = None

try:
    from docx import Document
except ImportError:
    Document = None

# Excel support
try:
    import openpyxl
except ImportError:
    openpyxl = None

try:
    import xlrd
except ImportError:
    xlrd = None

# OCR
try:
    import pytesseract
    from PIL import Image
except ImportError:
    pytesseract = None
    Image = None

# Embeddings
import time

from sqlalchemy import select, update

from backend.db import get_async_db
from backend.db.models import Document, Bot
from backend.db.models.document import DocumentVersion
from backend.vector_db import get_vector_db
from backend.gemini_client import get_gemini_client


class DocumentProcessor:
    """Process documents for RAG knowledge base"""

    def __init__(self):
        # Gemini client for embeddings (Vertex AI or Gemini API)
        self.client = get_gemini_client()

        # Chunk settings
        self.chunk_size = 1000  # characters per chunk
        self.chunk_overlap = 200  # overlap between chunks

        # OCR languages (supports multi-language)
        self.ocr_languages = os.getenv("OCR_LANGUAGES", "eng+rus+uzb_cyrl")

        # Retry settings for embeddings
        self.max_retries = 3
        self.retry_delay = 2  # seconds

    def extract_text_from_pdf(self, file_path: str) -> str:
        """Extract text from PDF file with OCR fallback for scanned PDFs"""
        if not PdfReader:
            raise ImportError("PyPDF2 not installed. Run: pip install PyPDF2")

        try:
            reader = PdfReader(file_path)
            text = ""
            for page in reader.pages:
                text += page.extract_text() + "\n"

            # If no text extracted (scanned PDF), try OCR
            if not text.strip():
                print("  ⚠️  No text found in PDF, attempting OCR...")
                # Convert PDF to images and OCR
                try:
                    import pdf2image
                    images = pdf2image.convert_from_path(file_path)

                    for i, image in enumerate(images):
                        print(f"    📄 OCR on page {i+1}/{len(images)}...")
                        page_text = pytesseract.image_to_string(image, lang=self.ocr_languages)
                        text += page_text + "\n"

                    print(f"  ✅ OCR completed: {len(text)} characters extracted")
                except ImportError:
                    raise ImportError("pdf2image not installed. For scanned PDFs, run: pip install pdf2image")
                except Exception as ocr_error:
                    raise ValueError(f"OCR failed on scanned PDF: {ocr_error}")

            return text.strip()
        except Exception as e:
            raise ValueError(f"Failed to extract text from PDF: {e}")

    def extract_text_from_docx(self, file_path: str) -> str:
        """Extract text from DOCX file"""
        if not Document:
            raise ImportError("python-docx not installed. Run: pip install python-docx")

        try:
            doc = Document(file_path)
            text = "\n".join([para.text for para in doc.paragraphs])
            return text.strip()
        except Exception as e:
            raise ValueError(f"Failed to extract text from DOCX: {e}")

    def extract_text_from_image(self, file_path: str) -> str:
        """Extract text from image using Tesseract OCR"""
        if not pytesseract or not Image:
            raise ImportError("pytesseract or Pillow not installed. Run: pip install pytesseract Pillow")

        try:
            img = Image.open(file_path)

            # Use Tesseract with configurable language support
            # Languages: eng (English), rus (Russian), uzb_cyrl (Uzbek Cyrillic)
            # Can be configured via OCR_LANGUAGES env variable
            text = pytesseract.image_to_string(img, lang=self.ocr_languages)

            return text.strip()
        except Exception as e:
            raise ValueError(f"Failed to extract text from image: {e}")

    def extract_text_from_txt(self, file_path: str) -> str:
        """Extract text from TXT file"""
        try:
            with open(file_path, 'r', encoding='utf-8') as f:
                return f.read().strip()
        except Exception as e:
            raise ValueError(f"Failed to read text file: {e}")

    def extract_text_from_xlsx(self, file_path: str) -> str:
        """Extract text from XLSX (Excel 2007+) file"""
        if not openpyxl:
            raise ImportError("openpyxl not installed. Run: pip install openpyxl")

        try:
            workbook = openpyxl.load_workbook(file_path, data_only=True)
            text_parts = []

            for sheet_name in workbook.sheetnames:
                sheet = workbook[sheet_name]
                text_parts.append(f"=== Sheet: {sheet_name} ===")

                for row in sheet.iter_rows():
                    row_values = []
                    for cell in row:
                        if cell.value is not None:
                            row_values.append(str(cell.value))
                    if row_values:
                        text_parts.append(" | ".join(row_values))

            return "\n".join(text_parts).strip()
        except Exception as e:
            raise ValueError(f"Failed to extract text from XLSX: {e}")

    def extract_text_from_xls(self, file_path: str) -> str:
        """Extract text from XLS (Excel 97-2003) file"""
        if not xlrd:
            raise ImportError("xlrd not installed. Run: pip install xlrd")

        try:
            workbook = xlrd.open_workbook(file_path)
            text_parts = []

            for sheet_idx in range(workbook.nsheets):
                sheet = workbook.sheet_by_index(sheet_idx)
                text_parts.append(f"=== Sheet: {sheet.name} ===")

                for row_idx in range(sheet.nrows):
                    row_values = []
                    for col_idx in range(sheet.ncols):
                        cell_value = sheet.cell_value(row_idx, col_idx)
                        if cell_value:
                            row_values.append(str(cell_value))
                    if row_values:
                        text_parts.append(" | ".join(row_values))

            return "\n".join(text_parts).strip()
        except Exception as e:
            raise ValueError(f"Failed to extract text from XLS: {e}")

    def extract_text(self, file_path: str, file_type: str) -> str:
        """Extract text based on file type"""
        extractors = {
            'pdf': self.extract_text_from_pdf,
            'docx': self.extract_text_from_docx,
            'doc': self.extract_text_from_docx,
            'xlsx': self.extract_text_from_xlsx,
            'xls': self.extract_text_from_xls,
            'txt': self.extract_text_from_txt,
            'jpg': self.extract_text_from_image,
            'jpeg': self.extract_text_from_image,
            'png': self.extract_text_from_image
        }

        extractor = extractors.get(file_type.lower())
        if not extractor:
            raise ValueError(f"Unsupported file type: {file_type}")

        return extractor(file_path)

    def chunk_text(self, text: str) -> List[str]:
        """
        Split text into semantic chunks

        Strategy:
        - Split by paragraphs first
        - Combine small paragraphs into chunks of ~1000 chars
        - Keep overlap for context continuity
        """
        # Split by double newlines (paragraphs)
        paragraphs = re.split(r'\n\s*\n', text)

        chunks = []
        current_chunk = ""

        for para in paragraphs:
            para = para.strip()
            if not para:
                continue

            # If adding this paragraph exceeds chunk size, save current chunk
            if len(current_chunk) + len(para) > self.chunk_size and current_chunk:
                chunks.append(current_chunk.strip())

                # Start new chunk with overlap from previous
                overlap_start = max(0, len(current_chunk) - self.chunk_overlap)
                current_chunk = current_chunk[overlap_start:] + "\n\n" + para
            else:
                current_chunk += "\n\n" + para if current_chunk else para

        # Add last chunk
        if current_chunk:
            chunks.append(current_chunk.strip())

        # If no chunks created (text too short), use entire text
        if not chunks and text:
            chunks = [text]

        return chunks

    def generate_embeddings(self, texts: List[str]) -> List[List[float]]:
        """
        Generate embeddings for text chunks using Gemini with retry logic

        Raises:
            Exception: If all retries fail
        """
        embeddings = []

        for i, text in enumerate(texts):
            embedding = None

            # Retry logic for embedding generation
            for attempt in range(self.max_retries):
                try:
                    from google.genai import types as genai_types
                    result = self.client.models.embed_content(
                        model="gemini-embedding-001",
                        contents=text,
                        config=genai_types.EmbedContentConfig(output_dimensionality=768)
                    )
                    embedding = result.embeddings[0].values
                    break  # Success - exit retry loop

                except Exception as e:
                    if attempt < self.max_retries - 1:
                        print(f"⚠️  Embedding failed (attempt {attempt + 1}/{self.max_retries}): {e}")
                        print(f"   Retrying in {self.retry_delay}s...")
                        time.sleep(self.retry_delay)
                    else:
                        # Final attempt failed
                        raise Exception(f"Failed to generate embedding after {self.max_retries} attempts: {e}")

            if embedding:
                embeddings.append(embedding)
                print(f"  ✓ Generated embedding {i+1}/{len(texts)}")

        return embeddings

    def count_tokens(self, text: str) -> int:
        """
        Estimate token count for text
        Simple approximation: ~4 chars per token for English, ~2 for Cyrillic
        For accurate counting, use tiktoken library
        """
        # Average token length estimation
        avg_chars_per_token = 3.5  # Conservative estimate for mixed languages
        return int(len(text) / avg_chars_per_token)

    def extract_keywords(self, text: str) -> str:
        """
        Extract keywords from document text using Gemini.
        Returns comma-separated list of keywords for Auto-RAG query matching.
        """
        try:
            # Use representative samples from different parts of the document
            # to capture keywords from beginning, middle, and end
            text_len = len(text)
            if text_len > 8000:
                # Take 3000 from start, 3000 from middle, 2000 from end
                mid_start = text_len // 2 - 1500
                sample_text = (
                    text[:3000] + "\n...\n" +
                    text[mid_start:mid_start + 3000] + "\n...\n" +
                    text[-2000:]
                )
            else:
                sample_text = text

            prompt = """Quyidagi matndan kalit so'zlarni ajratib ber.

MUHIM QOIDALAR:
- FAQAT matnda HAQIQATDA MAVJUD bo'lgan so'zlarni qaytar
- O'zingdan hech narsa qo'shma
- Matnda yo'q bo'lgan so'zni YOZMA

Nimalarni ajrat:
- Brand va mahsulot nomlari
- Mahsulot turlari va variantlari
- Texnik terminlar
- Xizmat turlari

Format: vergul bilan ajratilgan so'zlar, maksimum 50 ta

Matn:
""" + sample_text + """

Kalit so'zlar:"""

            response = self.client.models.generate_content(
                model="gemini-2.0-flash",
                contents=prompt
            )

            keywords = response.text.strip()

            # Clean up - remove extra whitespace and normalize
            keywords = ", ".join([k.strip() for k in keywords.split(",") if k.strip()])

            print(f"  🔑 Extracted keywords: {keywords[:100]}...")
            return keywords

        except Exception as e:
            print(f"  ⚠️ Keyword extraction failed: {e}")
            return ""

    def extract_variables(self, text: str) -> dict:
        """
        Extract structured variables (prices, contacts, delivery, etc.) from document.
        Returns a dict with categories: products, delivery, contacts, promotions, rules.
        These are injected into every chat request so the bot never gets critical facts wrong.
        """
        try:
            import json as json_mod

            # Gemini Flash handles up to 1M tokens — 100K chars (~30K tokens) is safe
            text_len = len(text)
            if text_len > 100000:
                # For very long docs, take 5 sections
                section = text_len // 5
                sample_text = (
                    text[:20000] + "\n...\n" +
                    text[section:section + 15000] + "\n...\n" +
                    text[section*2:section*2 + 15000] + "\n...\n" +
                    text[section*3:section*3 + 15000] + "\n...\n" +
                    text[-15000:]
                )
            else:
                sample_text = text

            prompt = """Quyidagi hujjatdan FAQAT aniq faktlarni JSON formatda ajrat.
O'zingdan HECH NARSA qo'shma — faqat hujjatda HAQIQATDA yozilgan ma'lumotlarni qaytar.
Agar biror kategoriyada ma'lumot bo'lmasa, bo'sh array [] qaytar.

JSON format:
{
  "products": [{"name": "mahsulot nomi", "price": "narxi so'm da", "description": "qisqa tavsif"}],
  "delivery": [{"region": "hudud", "price": "narxi", "time": "vaqti", "payment": "to'lov usuli"}],
  "contacts": [{"type": "phone/telegram/card/link/email", "value": "qiymat", "note": "izoh"}],
  "promotions": [{"condition": "shart", "offer": "taklif"}],
  "rules": ["muhim qoida yoki cheklov matni"]
}

MUHIM:
- products: FAQAT narxi bor mahsulotlarni qo'sh. Narxni aniq yoz (masalan "120,000 so'm")
- delivery: yetkazib berish shartlari — hudud, narx, vaqt, to'lov usuli
- contacts: telefon, telegram, karta raqam, to'lov link, email
- promotions: aksiya sharti va taklifi
- rules: muhim cheklovlar, ogohlantirishlar (masalan "filiallar yo'q", "faqat 1 xil spray")
- Maksimum 30 ta element jami (barcha kategoriyalar bo'yicha)
- FAQAT JSON qaytar, boshqa hech narsa yozma!

Hujjat:
""" + sample_text

            response = self.client.models.generate_content(
                model="gemini-2.0-flash",
                contents=prompt
            )

            result_text = response.text.strip()

            # Clean markdown code block if present
            if result_text.startswith("```"):
                result_text = result_text.split("\n", 1)[1] if "\n" in result_text else result_text[3:]
                if result_text.endswith("```"):
                    result_text = result_text[:-3].strip()

            variables = json_mod.loads(result_text)

            # Validate structure
            valid_keys = {"products", "delivery", "contacts", "promotions", "rules"}
            variables = {k: v for k, v in variables.items() if k in valid_keys and isinstance(v, list)}

            # Ensure all categories exist
            for key in valid_keys:
                if key not in variables:
                    variables[key] = []

            total_items = sum(len(v) for v in variables.values())
            print(f"  📋 Extracted variables: {total_items} items ({', '.join(f'{k}:{len(v)}' for k, v in variables.items() if v)})")
            return variables

        except Exception as e:
            print(f"  ⚠️ Variable extraction failed: {e}")
            import traceback
            traceback.print_exc()
            return {}

    async def process_document(self, document_id: int, version_id: Optional[int] = None):
        """
        Main processing pipeline:
        1. Extract text
        2. Extract keywords (for speech recognition)
        3. Chunk text
        4. Generate embeddings
        5. Store in VectorDB
        6. Update database status

        Args:
            document_id: Document ID
            version_id: Optional version ID (if None, uses deprecated Document fields for backward compatibility)
        """
        version_info = f", version {version_id}" if version_id else ""
        print(f"📄 Processing document {document_id}{version_info}...")

        try:
            # Get document/version info from PostgreSQL
            async with get_async_db() as session:
                # Get document info
                result = await session.execute(
                    select(Document).where(Document.id == document_id)
                )
                doc = result.scalar_one_or_none()

                if not doc:
                    raise ValueError(f"Document {document_id} not found")

                user_id = doc.user_id
                bot_id = doc.bot_id

                # If version_id provided, get version info
                if version_id:
                    result = await session.execute(
                        select(DocumentVersion).where(DocumentVersion.id == version_id)
                    )
                    version = result.scalar_one_or_none()

                    if not version:
                        raise ValueError(f"Version {version_id} not found")

                    file_path = version.file_path
                    file_type = version.file_type
                    original_filename = version.original_filename

                    # Update version status to processing
                    await session.execute(
                        update(DocumentVersion)
                        .where(DocumentVersion.id == version_id)
                        .values(processing_status='processing')
                    )
                else:
                    # Backward compatibility: use deprecated Document fields
                    file_path = doc.file_path
                    file_type = doc.file_type
                    original_filename = doc.original_filename

                    # Update document status to processing
                    await session.execute(
                        update(Document)
                        .where(Document.id == document_id)
                        .values(processing_status='processing')
                    )

            # 1. Extract text
            print(f"  📝 Extracting text from {file_type}...")
            text = self.extract_text(file_path, file_type)

            if not text:
                raise ValueError("No text extracted from document")

            # 2. Extract keywords for speech recognition
            print(f"  🔑 Extracting keywords...")
            keywords = self.extract_keywords(text)

            # 3. Chunk text
            print(f"  ✂️  Chunking text...")
            chunks = self.chunk_text(text)
            print(f"  ✅ Created {len(chunks)} chunks")

            # 4. Generate embeddings
            print(f"  🧠 Generating embeddings...")
            embeddings = self.generate_embeddings(chunks)

            # 5. Store in VectorDB
            print(f"  💾 Storing in VectorDB...")

            # Check if using CloudVectorDB (async) - use directly to avoid timeout issues
            import os
            provider = os.getenv("VECTOR_DB_PROVIDER", "local").lower()

            if provider in ("cloud", "postgres"):
                # Use CloudVectorDB directly (async) instead of sync wrapper
                print(f"     DEBUG: Using CloudVectorDB (async) directly")
                from backend.cloud_vector_db import CloudVectorDB
                vdb_async = CloudVectorDB()
                await vdb_async.connect()
                use_async = True
            else:
                # Use ChromaDB (sync)
                print(f"     DEBUG: Using ChromaDB (sync wrapper)")
                vdb = get_vector_db()
                if vdb is None:
                    raise ValueError("VectorDB not available")
                use_async = False

            print(f"     DEBUG: Starting to process {len(chunks)} chunks...")
            # Store with metadata (include version_id for filtering)
            for i, (chunk, embedding) in enumerate(zip(chunks, embeddings)):
                metadata = {
                    'document_id': document_id,
                    'version_id': version_id,  # For RAG filtering by version
                    'user_id': user_id,
                    'bot_id': bot_id,  # For RAG filtering by bot
                    'chunk_index': i,
                    'total_chunks': len(chunks),
                    'source': original_filename,
                    'type': 'document'
                }

                # Add to VectorDB with unique ID (include version for uniqueness)
                if version_id:
                    chunk_id = f"doc_{document_id}_v{version_id}_chunk_{i}"
                else:
                    chunk_id = f"doc_{document_id}_chunk_{i}"

                print(f"     DEBUG: Adding chunk {i+1}/{len(chunks)} (id={chunk_id})...")
                try:
                    if use_async:
                        # Async call - no timeout issues
                        await vdb_async.add(
                            ids=[chunk_id],
                            embeddings=[embedding],
                            documents=[chunk],
                            metadatas=[metadata]
                        )
                    else:
                        # Sync call
                        vdb.add(
                            ids=[chunk_id],
                            embeddings=[embedding],
                            documents=[chunk],
                            metadatas=[metadata]
                        )
                    print(f"     DEBUG: Chunk {i+1} added successfully")
                except Exception as e:
                    print(f"     DEBUG: ERROR adding chunk {i+1}: {type(e).__name__}: {e}")
                    import traceback
                    print("     DEBUG: Full traceback:")
                    traceback.print_exc()
                    raise

            # Close async connection if used
            if use_async:
                await vdb_async.close()

            print(f"     DEBUG: All {len(chunks)} chunks processed successfully")

            # 6. Extract structured variables (prices, contacts, etc.)
            if bot_id:
                print(f"  📋 Extracting variables for bot {bot_id}...")
                variables = self.extract_variables(text)

                if variables:
                    import json as json_mod
                    async with get_async_db() as session:
                        await session.execute(
                            update(Bot)
                            .where(Bot.id == bot_id)
                            .values(variables=variables)
                        )
                    print(f"  ✅ Variables saved to bot {bot_id}")

            # 7. Update database - mark as completed with keywords
            token_count = self.count_tokens(text)
            async with get_async_db() as session:
                if version_id:
                    # Update DocumentVersion
                    await session.execute(
                        update(DocumentVersion)
                        .where(DocumentVersion.id == version_id)
                        .values(
                            processing_status='completed',
                            extracted_text=text,
                            num_chunks=len(chunks),
                            num_tokens=token_count,
                            keywords=keywords
                        )
                    )
                    # Also update deprecated Document fields for backward compatibility
                    await session.execute(
                        update(Document)
                        .where(Document.id == document_id)
                        .values(
                            processing_status='completed',
                            extracted_text=text,
                            num_chunks=len(chunks),
                            num_tokens=token_count,
                            keywords=keywords
                        )
                    )
                else:
                    # Backward compatibility: update Document only
                    await session.execute(
                        update(Document)
                        .where(Document.id == document_id)
                        .values(
                            processing_status='completed',
                            extracted_text=text,
                            num_chunks=len(chunks),
                            num_tokens=token_count,
                            keywords=keywords
                        )
                    )

            print(f"✅ Document {document_id}{version_info} processed successfully!")

        except Exception as e:
            # Update status to failed
            error_msg = str(e)
            print(f"❌ Processing failed: {error_msg}")

            async with get_async_db() as session:
                if version_id:
                    await session.execute(
                        update(DocumentVersion)
                        .where(DocumentVersion.id == version_id)
                        .values(
                            processing_status='failed',
                            processing_error=error_msg
                        )
                    )
                # Always update Document for backward compatibility
                await session.execute(
                    update(Document)
                    .where(Document.id == document_id)
                    .values(
                        processing_status='failed',
                        processing_error=error_msg
                    )
                )


# Global processor instance
_processor = None

def get_document_processor() -> DocumentProcessor:
    """Get global document processor instance"""
    global _processor
    if _processor is None:
        _processor = DocumentProcessor()
    return _processor


async def process_document(document_id: int, version_id: Optional[int] = None):
    """Process a document (wrapper for background task)

    Args:
        document_id: Document ID
        version_id: Optional version ID (if None, uses deprecated Document fields)
    """
    processor = get_document_processor()
    await processor.process_document(document_id, version_id)
