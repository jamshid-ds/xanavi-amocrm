"""
Document Models

RAG documents and knowledge bases with versioning support.
"""

from datetime import datetime
from typing import Optional, Any, List, TYPE_CHECKING

from sqlalchemy import Integer, String, Text, ForeignKey, Index, DateTime, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.db.base import Base

if TYPE_CHECKING:
    from backend.db.models.user import User
    from backend.db.models.dynamic_column import DynamicColumn
    from backend.db.models.agent import UserAgent


class DocumentVersion(Base):
    """
    Version of a document with actual file data.

    Documents can have multiple versions, allowing users to upload new versions
    and switch between them without breaking agent/flow references.

    Attributes:
        id: Primary key
        document_id: Parent document ID
        user_id: Owner user ID
        version_number: Version number (1, 2, 3...)
        filename: System filename (UUID_originalname)
        original_filename: Original uploaded filename
        file_type: File extension (pdf, docx, txt, etc.)
        file_size: File size in bytes
        file_path: Local filesystem path
        processing_status: pending, processing, completed, failed
        processing_error: Error message if failed
        extracted_text: Full extracted text content
        num_chunks: Number of vector chunks created
        num_tokens: Total tokens in document
        keywords: Extracted keywords for search
        created_at: Version creation timestamp
    """

    __tablename__ = "document_versions"

    __table_args__ = (
        UniqueConstraint('document_id', 'version_number', name='uq_document_version'),
        Index('idx_doc_versions_document', 'document_id'),
        Index('idx_doc_versions_user', 'user_id'),
        Index('idx_doc_versions_status', 'processing_status'),
    )

    # Primary key
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    # Foreign keys
    document_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('documents.id', ondelete='CASCADE'),
        nullable=False
    )
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('users.id', ondelete='CASCADE'),
        nullable=False
    )

    # Version number
    version_number: Mapped[int] = mapped_column(Integer, default=1, nullable=False)

    # File info
    filename: Mapped[str] = mapped_column(String(500), nullable=False)
    original_filename: Mapped[str] = mapped_column(String(500), nullable=False)
    file_type: Mapped[str] = mapped_column(String(50), nullable=False)
    file_size: Mapped[int] = mapped_column(Integer, nullable=False)
    file_path: Mapped[str] = mapped_column(Text, nullable=False)

    # Processing status
    processing_status: Mapped[str] = mapped_column(String(50), default='pending', nullable=False)
    processing_error: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Extracted content
    extracted_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    num_chunks: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    num_tokens: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    keywords: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Timestamp
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)

    # Relationships
    document: Mapped["Document"] = relationship(
        "Document",
        back_populates="versions",
        foreign_keys=[document_id]
    )
    user: Mapped["User"] = relationship("User")

    def __repr__(self) -> str:
        return f"<DocumentVersion(id={self.id}, document_id={self.document_id}, v{self.version_number}, status='{self.processing_status}')>"


class Document(Base):
    """
    RAG document container model with versioning support.

    The document acts as a container that can have multiple versions.
    The active_version_id points to the currently active version.
    Agents/flows reference the document ID, and automatically use the active version.

    Attributes:
        id: Primary key
        user_id: Owner user ID
        display_name: Display name for UI
        upload_date: Document creation timestamp
        active_version_id: Currently active version FK
        doc_metadata: JSON metadata

        # DEPRECATED - these columns are kept for backward compatibility during migration
        # File data is now stored in DocumentVersion
        filename, original_filename, file_type, file_size, file_path,
        processing_status, processing_error, extracted_text, num_chunks, num_tokens, keywords
    """

    __tablename__ = "documents"

    __table_args__ = (
        Index('idx_documents_user', 'user_id'),
        Index('idx_documents_status', 'processing_status'),
    )

    # Primary key
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    # Owner
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('users.id', ondelete='CASCADE'),
        nullable=False
    )

    # Bot association (for RAG per bot) - DEPRECATED, use agent_documents instead
    bot_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)

    # Display name for UI
    display_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    # Upload date (document creation)
    upload_date: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)

    # Metadata (renamed to avoid SQLAlchemy reserved name conflict)
    doc_metadata: Mapped[Optional[Any]] = mapped_column('metadata', JSONB, nullable=True)

    # Active version FK (circular reference, use use_alter)
    active_version_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey('document_versions.id', ondelete='SET NULL', use_alter=True, name='fk_documents_active_version'),
        nullable=True
    )

    # ============================================================
    # DEPRECATED COLUMNS - kept for backward compatibility
    # After migration, these can be removed
    # ============================================================
    keywords: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    filename: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)  # Made nullable
    original_filename: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)  # Made nullable
    file_type: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)  # Made nullable
    file_size: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)  # Made nullable
    file_path: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # Made nullable
    processing_status: Mapped[str] = mapped_column(String(50), default='pending', nullable=False)
    processing_error: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    extracted_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    num_chunks: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    num_tokens: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    # ============================================================

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="documents")

    # Versions relationship
    versions: Mapped[List["DocumentVersion"]] = relationship(
        "DocumentVersion",
        back_populates="document",
        cascade="all, delete-orphan",
        foreign_keys="DocumentVersion.document_id",
        lazy="noload"
    )

    # Active version relationship (separate from versions to avoid conflicts)
    active_version: Mapped[Optional["DocumentVersion"]] = relationship(
        "DocumentVersion",
        foreign_keys=[active_version_id],
        post_update=True,
        lazy="joined"
    )

    column_assignments: Mapped[List["ColumnDocument"]] = relationship(
        "ColumnDocument",
        back_populates="document",
        cascade="all, delete-orphan",
        lazy="noload"
    )
    agent_assignments: Mapped[List["AgentDocument"]] = relationship(
        "AgentDocument",
        back_populates="document",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    def __repr__(self) -> str:
        version_info = f", active_v={self.active_version_id}" if self.active_version_id else ""
        name = self.display_name or (self.active_version.original_filename if self.active_version else self.original_filename)
        return f"<Document(id={self.id}, name='{name}'{version_info})>"

    @property
    def current_filename(self) -> Optional[str]:
        """Get filename from active version or fallback to deprecated column"""
        if self.active_version:
            return self.active_version.original_filename
        return self.original_filename

    @property
    def current_file_type(self) -> Optional[str]:
        """Get file_type from active version or fallback to deprecated column"""
        if self.active_version:
            return self.active_version.file_type
        return self.file_type

    @property
    def current_file_size(self) -> Optional[int]:
        """Get file_size from active version or fallback to deprecated column"""
        if self.active_version:
            return self.active_version.file_size
        return self.file_size

    @property
    def current_processing_status(self) -> str:
        """Get processing_status from active version or fallback to deprecated column"""
        if self.active_version:
            return self.active_version.processing_status
        return self.processing_status

    @property
    def current_num_chunks(self) -> int:
        """Get num_chunks from active version or fallback to deprecated column"""
        if self.active_version:
            return self.active_version.num_chunks
        return self.num_chunks

    @property
    def current_keywords(self) -> Optional[str]:
        """Get keywords from active version or fallback to deprecated column"""
        if self.active_version:
            return self.active_version.keywords
        return self.keywords


class ColumnDocument(Base):
    """
    Association between dynamic columns and documents.

    Attributes:
        id: Primary key
        column_id: Dynamic column ID
        document_id: Document ID
        assigned_at: Assignment timestamp
    """

    __tablename__ = "column_documents"

    __table_args__ = (
        UniqueConstraint('column_id', 'document_id', name='uq_column_document'),
        Index('idx_column_documents_column', 'column_id'),
        Index('idx_column_documents_document', 'document_id'),
    )

    # Primary key
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    # Foreign keys
    column_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('dynamic_columns.id', ondelete='CASCADE'),
        nullable=False
    )
    document_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('documents.id', ondelete='CASCADE'),
        nullable=False
    )

    # Timestamp
    assigned_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)

    # Relationships
    column: Mapped["DynamicColumn"] = relationship("DynamicColumn", back_populates="document_assignments")
    document: Mapped["Document"] = relationship("Document", back_populates="column_assignments")

    def __repr__(self) -> str:
        return f"<ColumnDocument(column_id={self.column_id}, document_id={self.document_id})>"


class BotKnowledgeBase(Base):
    """
    Knowledge base for bot RAG.

    Attributes:
        id: UUID primary key
        user_id: Owner user ID
        name: Knowledge base name
        description: Description
        embedding_model: Embedding model name
        chunk_size: Chunk size for splitting
        chunk_overlap: Overlap between chunks
    """

    __tablename__ = "bot_knowledge_bases"

    __table_args__ = (
        Index('idx_bot_kb_user', 'user_id'),
    )

    # Primary key (UUID)
    id: Mapped[str] = mapped_column(String(36), primary_key=True)

    # Owner
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('users.id', ondelete='CASCADE'),
        nullable=False
    )

    # KB info
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Settings
    embedding_model: Mapped[str] = mapped_column(String(100), default='text-embedding-3-small', nullable=False)
    chunk_size: Mapped[int] = mapped_column(Integer, default=1000, nullable=False)
    chunk_overlap: Mapped[int] = mapped_column(Integer, default=200, nullable=False)

    # Timestamps
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        nullable=False
    )

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="knowledge_bases")
    documents: Mapped[List["BotKnowledgeDocument"]] = relationship(
        "BotKnowledgeDocument",
        back_populates="knowledge_base",
        cascade="all, delete-orphan",
        lazy="noload"
    )

    def __repr__(self) -> str:
        return f"<BotKnowledgeBase(id='{self.id}', name='{self.name}')>"


class BotKnowledgeDocument(Base):
    """
    Document in a bot knowledge base.

    Attributes:
        id: UUID primary key
        kb_id: Knowledge base ID
        filename: Document filename
        file_type: File type
        file_size: File size in bytes
        chunk_count: Number of chunks
        status: processing, completed, failed
        error_message: Error if failed
    """

    __tablename__ = "bot_knowledge_documents"

    __table_args__ = (
        Index('idx_bot_docs_kb', 'kb_id'),
    )

    # Primary key (UUID)
    id: Mapped[str] = mapped_column(String(36), primary_key=True)

    # Foreign key
    kb_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey('bot_knowledge_bases.id', ondelete='CASCADE'),
        nullable=False
    )

    # Document info
    filename: Mapped[str] = mapped_column(String(500), nullable=False)
    file_type: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    file_size: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    chunk_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    # Status
    status: Mapped[str] = mapped_column(String(50), default='processing', nullable=False)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Timestamp
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)

    # Relationships
    knowledge_base: Mapped["BotKnowledgeBase"] = relationship("BotKnowledgeBase", back_populates="documents")

    def __repr__(self) -> str:
        return f"<BotKnowledgeDocument(id='{self.id}', filename='{self.filename}')>"


class AgentDocument(Base):
    """
    Association between AI agents and documents for RAG.

    Attributes:
        id: Primary key
        agent_id: AI agent ID
        document_id: Document ID
        user_id: Owner user ID
        created_at: Assignment timestamp
    """

    __tablename__ = "agent_documents"

    __table_args__ = (
        UniqueConstraint('agent_id', 'document_id', name='uq_agent_document'),
        Index('idx_agent_documents_agent', 'agent_id'),
        Index('idx_agent_documents_document', 'document_id'),
        Index('idx_agent_documents_user', 'user_id'),
    )

    # Primary key
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    # Foreign keys
    agent_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey('user_agents.id', ondelete='CASCADE'),
        nullable=False
    )
    document_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('documents.id', ondelete='CASCADE'),
        nullable=False
    )
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey('users.id', ondelete='CASCADE'),
        nullable=False
    )

    # Timestamp
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)

    # Relationships
    agent: Mapped["UserAgent"] = relationship("UserAgent", back_populates="document_assignments")
    document: Mapped["Document"] = relationship("Document", back_populates="agent_assignments")

    def __repr__(self) -> str:
        return f"<AgentDocument(agent_id='{self.agent_id}', document_id={self.document_id})>"
