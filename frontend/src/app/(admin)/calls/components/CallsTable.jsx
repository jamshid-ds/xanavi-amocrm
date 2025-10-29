import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Grid } from 'gridjs-react';
import { h } from 'gridjs';
import { Card, CardBody, CardHeader, Badge, Button, Modal, Row, Col, Tooltip as BSTooltip, OverlayTrigger } from 'react-bootstrap';
import { getCalls, getColumns, exportCalls, getOperators, getQualityAssessments } from '@/services/api';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import WaveSurfer from 'wavesurfer.js';
import { Tooltip } from 'bootstrap';
import ColumnsDropdown from './ColumnsDropdown';
import SourceFilterDropdown from './SourceFilterDropdown';

const CallsTable = () => {
  const { t, i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();

  const [columns, setColumns] = useState([]);
  const [operators, setOperators] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showContentModal, setShowContentModal] = useState(false);
  const [modalContent, setModalContent] = useState({ title: '', content: '' });
  const [activeFilters, setActiveFilters] = useState(null);
  const [totalCalls, setTotalCalls] = useState(0);
  const [calls, setCalls] = useState([]);
  const [loadingCalls, setLoadingCalls] = useState(false);
  const [wavesurfer, setWavesurfer] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioLoading, setAudioLoading] = useState(false);
  const [duration, setDuration] = useState(0);
  const [showColumnsDropdown, setShowColumnsDropdown] = useState(false);
  const [columnsAnchorEl, setColumnsAnchorEl] = useState(null);
  const [showSourceFilterDropdown, setShowSourceFilterDropdown] = useState(false);
  const [sourceFilterAnchorEl, setSourceFilterAnchorEl] = useState(null);
  const [showCopyTooltip, setShowCopyTooltip] = useState(false);
  const gridRef = useRef(null);
  const cardBodyRef = useRef(null);
  const waveformRef = useRef(null);
  const timeDisplayRef = useRef(null);
  const currentTimeRef = useRef(0);

  // Read filters from URL
  const searchQuery = searchParams.get('search') || '';
  const currentPage = parseInt(searchParams.get('page')) || 1;
  const timeFilter = searchParams.get('time_filter') || 'all_time';
  const operatorId = searchParams.get('operator_id') ? parseInt(searchParams.get('operator_id')) : null;
  const hiddenColumns = searchParams.get('hidden_columns') || '';

  // Helper function to get date range from time filter
  const getDateRangeFromFilter = (filterKey) => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    switch (filterKey) {
      case 'today':
        return { start: today, end: now };
      case 'yesterday':
        const yesterday = new Date(today);
        yesterday.setDate(yesterday.getDate() - 1);
        const yesterdayEnd = new Date(today);
        return { start: yesterday, end: yesterdayEnd };
      case 'this_week':
        // Last 7 days
        const weekStart = new Date(now);
        weekStart.setDate(weekStart.getDate() - 7);
        return { start: weekStart, end: now };
      case 'last_week':
        // 7-14 days ago
        const lastWeekEnd = new Date(now);
        lastWeekEnd.setDate(lastWeekEnd.getDate() - 7);
        const lastWeekStart = new Date(lastWeekEnd);
        lastWeekStart.setDate(lastWeekStart.getDate() - 7);
        return { start: lastWeekStart, end: lastWeekEnd };
      case 'this_month':
        // Last 30 days
        const monthStart = new Date(now);
        monthStart.setDate(monthStart.getDate() - 30);
        return { start: monthStart, end: now };
      case 'last_month':
        // 30-60 days ago
        const lastMonthEnd = new Date(now);
        lastMonthEnd.setDate(lastMonthEnd.getDate() - 30);
        const lastMonthStart = new Date(lastMonthEnd);
        lastMonthStart.setDate(lastMonthStart.getDate() - 30);
        return { start: lastMonthStart, end: lastMonthEnd };
      case 'this_year':
        // Last 365 days
        const yearStart = new Date(now);
        yearStart.setDate(yearStart.getDate() - 365);
        return { start: yearStart, end: now };
      case 'all_time':
      default:
        return null;
    }
  };

  const fetchColumns = async () => {
    try {
      const columnsData = await getColumns();
      setColumns(columnsData.filter(col => col.is_active));
    } catch (error) {
      console.error('Error fetching columns:', error);
    }
  };

  const fetchOperators = async () => {
    try {
      const operatorsData = await getOperators();
      setOperators(operatorsData);
    } catch (error) {
      console.error('Error fetching operators:', error);
    }
  };

  useEffect(() => {
    fetchColumns();
    fetchOperators();
    setLoading(false);
  }, []);

  // Initialize activeFilters from URL when columns are loaded
  useEffect(() => {
    if (columns.length > 0 && hiddenColumns) {
      const hiddenList = hiddenColumns.split(',').filter(Boolean);
      const columnVisibility = {};

      // Set all columns to visible by default
      columns.forEach(col => {
        columnVisibility[col.column_name] = true;
      });

      // Set static columns to visible
      columnVisibility['id'] = true;
      columnVisibility['phone_number'] = true;
      columnVisibility['creation_date'] = true;
      columnVisibility['transcription'] = true;

      // Set hidden columns to false
      hiddenList.forEach(colName => {
        columnVisibility[colName] = false;
      });

      setActiveFilters({ columnVisibility });
    }
  }, [columns, hiddenColumns]);

  // Update URL parameters
  const updateURLParams = useCallback((updates) => {
    setSearchParams(prev => {
      const newParams = new URLSearchParams(prev);

      Object.entries(updates).forEach(([key, value]) => {
        if (value === null || value === undefined || value === '') {
          newParams.delete(key);
        } else {
          newParams.set(key, String(value));
        }
      });

      return newParams;
    });
  }, [setSearchParams]);

  // Fetch calls data
  const fetchCalls = async () => {
    try {
      setLoadingCalls(true);
      const params = { page: currentPage, limit: 50 };

      // Add search query
      if (searchQuery.trim()) {
        params.search = searchQuery.trim();
      }

      // Add operator filter
      if (operatorId) {
        params.operator_id = operatorId;
      }

      // Add date range filter
      if (timeFilter && timeFilter !== 'all_time') {
        if (timeFilter === 'custom') {
          // For custom date range, get from URL params directly
          const startDate = searchParams.get('start_date');
          const endDate = searchParams.get('end_date');
          if (startDate && endDate) {
            params.start_date = parseInt(startDate);
            params.end_date = parseInt(endDate);
          }
        } else {
          // For quick filters, calculate date range
          const dateRange = getDateRangeFromFilter(timeFilter);
          if (dateRange) {
            params.start_date = Math.floor(dateRange.start.getTime() / 1000);
            params.end_date = Math.floor(dateRange.end.getTime() / 1000);
          }
        }
      }

      // Add source type filter
      const sourceTypesParam = searchParams.get('source_types');
      if (sourceTypesParam) {
        params.source_types = sourceTypesParam;
      }

      // Add column filters
      const columnFiltersParam = searchParams.get('column_filters');
      if (columnFiltersParam) {
        try {
          params.column_filters = columnFiltersParam; // Send as JSON string
        } catch (e) {
          console.error('Error parsing column filters:', e);
        }
      }

      console.log('📊 Fetching calls with params:', params);
      const data = await getCalls(params);
      console.log('✅ Calls response:', data);
      console.log('   data.data:', data.data);
      console.log('   data.total:', data.total);

      // Fetch quality assessments ONLY for calls on current page (performance optimization)
      try {
        if (data.data && data.data.length > 0) {
          const callIds = data.data.map(call => call.id).join(',');
          const qualityParams = {
            limit: 10000, // High limit but filtered by call_ids
            call_ids: callIds // Only fetch quality for current page calls
          };

          const qualityData = await getQualityAssessments(qualityParams);
          console.log('✅ Quality assessments response:', qualityData);

          // Create a map of call_id -> quality assessment
          const qualityMap = {};
          if (qualityData && qualityData.data) {
            qualityData.data.forEach(qa => {
              qualityMap[qa.call_id] = {
                total_score: qa.total_score,
                opening_score: qa.opening_score,
                discovery_score: qa.discovery_score,
                presentation_score: qa.presentation_score,
                objection_score: qa.objection_score,
                closing_score: qa.closing_score,
                top_strengths: qa.top_strengths,
                top_improvements: qa.top_improvements
              };
            });
          }

          // Merge quality data with calls
          const callsWithQuality = data.data.map(call => ({
            ...call,
            quality: qualityMap[call.id] || null
          }));

          setCalls(callsWithQuality);
        } else {
          setCalls(data.data || []);
        }
      } catch (qualityError) {
        console.error('Error fetching quality assessments:', qualityError);
        // If quality fetch fails, still show calls without quality data
        setCalls(data.data);
      }

      setTotalCalls(data.total);
    } catch (error) {
      console.error('Error fetching calls:', error);
    } finally {
      setLoadingCalls(false);
    }
  };

  // Fetch calls when URL params change
  useEffect(() => {
    fetchCalls();
  }, [searchParams]);

  // Handle page change
  const handlePageChange = useCallback((newPage) => {
    updateURLParams({ page: newPage });
  }, [updateURLParams]);

  // Handle export to Excel
  const handleExport = async () => {
    try {
      const params = {};
      if (searchQuery.trim()) {
        params.search = searchQuery.trim();
      }

      // Add date range filter if active
      if (timeFilter && timeFilter !== 'all_time') {
        if (timeFilter === 'custom') {
          // For custom date range, get from URL params directly
          const startDate = searchParams.get('start_date');
          const endDate = searchParams.get('end_date');
          if (startDate && endDate) {
            params.start_date = parseInt(startDate);
            params.end_date = parseInt(endDate);
          }
        } else {
          // For quick filters, calculate date range
          const dateRange = getDateRangeFromFilter(timeFilter);
          if (dateRange) {
            params.start_date = Math.floor(dateRange.start.getTime() / 1000);
            params.end_date = Math.floor(dateRange.end.getTime() / 1000);
          }
        }
      }

      const data = await exportCalls(params);

      if (!data.data || data.data.length === 0) {
        alert('No data to export');
        return;
      }

      // Dynamically import xlsx
      const XLSX = await import('xlsx');

      // Prepare data for Excel
      const headers = ['ID', 'Phone', 'Created At'];
      columns.forEach(col => {
        const isVisible = activeFilters?.columnVisibility?.[col.column_name] !== false;
        if (isVisible) {
          headers.push(col.title);
        }
      });
      headers.push('Tokens');
      headers.push('Transcription');

      const excelData = [headers];

      data.data.forEach(call => {
        const dateObj = new Date(call.created_at);
        const formattedDate = dateObj.toLocaleString('en-US', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          timeZone: 'Asia/Tashkent'
        });

        // Format contact based on source type
        const contactDisplay = call.source_type === 'instagram'
          ? (call.phone_number ? `@${call.phone_number}` : 'N/A')
          : (call.phone_number || 'N/A');

        const row = [
          call.id,
          contactDisplay,
          formattedDate
        ];

        columns.forEach(col => {
          const isVisible = activeFilters?.columnVisibility?.[col.column_name] !== false;
          if (isVisible) {
            const value = call.dynamic_columns?.[col.column_name] || '-';
            row.push(value);
          }
        });

        row.push(call.token_count || '-');
        row.push(call.transcription || 'No transcription');

        excelData.push(row);
      });

      // Create workbook and worksheet
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet(excelData);

      // Set column widths
      const colWidths = headers.map((header, idx) => {
        if (idx === 0) return { wch: 5 }; // ID
        if (idx === 1) return { wch: 15 }; // Phone
        if (idx === 2) return { wch: 20 }; // Created At
        if (idx === headers.length - 1) return { wch: 50 }; // Transcription
        return { wch: 20 }; // Dynamic columns
      });
      ws['!cols'] = colWidths;

      // Add worksheet to workbook
      XLSX.utils.book_append_sheet(wb, ws, 'Calls');

      // Generate Excel file and download
      XLSX.writeFile(wb, `calls_export_${new Date().toISOString().split('T')[0]}.xlsx`);

    } catch (error) {
      console.error('Error exporting calls:', error);
      alert('Failed to export calls. Please try again.');
    }
  };

  // Handle reset filters
  const handleResetFilters = useCallback(() => {
    // Clear all filters and reset to defaults
    setActiveFilters(null);

    // Reset URL to just view=calls
    setSearchParams({ view: 'calls' });
  }, [setSearchParams]);

  // Toggle columns dropdown
  const toggleColumnsDropdown = (event) => {
    setColumnsAnchorEl(event.currentTarget);
    setShowColumnsDropdown(!showColumnsDropdown);
  };

  // Toggle source filter dropdown
  const toggleSourceFilterDropdown = (event) => {
    setSourceFilterAnchorEl(event.currentTarget);
    setShowSourceFilterDropdown(!showSourceFilterDropdown);
  };

  // Handle columns filter apply
  const handleApplyColumnsFilter = (filters) => {
    setActiveFilters((prev) => ({ ...prev, ...filters }));

    // Save hidden columns to URL
    const hiddenCols = Object.entries(filters.columnVisibility || {})
      .filter(([_, visible]) => !visible)
      .map(([name, _]) => name)
      .join(',');

    const params = new URLSearchParams(searchParams);
    if (hiddenCols) {
      params.set('hidden_columns', hiddenCols);
    } else {
      params.delete('hidden_columns');
    }

    // Save column filters to URL
    if (filters.columnFilters && Object.keys(filters.columnFilters).length > 0) {
      params.set('column_filters', JSON.stringify(filters.columnFilters));
    } else {
      params.delete('column_filters');
    }

    setSearchParams(params);
  };

  // Handle source filter apply
  const handleApplySourceFilter = (filters) => {
    setActiveFilters((prev) => ({ ...prev, ...filters }));

    // Save source types to URL
    const selectedSources = Object.entries(filters.sourceTypes || {})
      .filter(([_, selected]) => selected)
      .map(([type, _]) => type)
      .join(',');

    const params = new URLSearchParams(searchParams);
    if (selectedSources) {
      params.set('source_types', selectedSources);
    } else {
      params.delete('source_types');
    }
    setSearchParams(params);
  };

  // Handle row click to show transcription chat
  const handleRowClick = useCallback((call) => {
    // Format contact based on source type
    const contactDisplay = call.source_type === 'instagram'
      ? (call.phone_number ? `@${call.phone_number}` : 'N/A')
      : (call.phone_number || 'N/A');

    setModalContent({
      title: `${t('calls.transcription')} - ${contactDisplay}`,
      contact: contactDisplay,  // Store contact separately for Recording title
      content: call.transcription || 'No transcription',
      isChat: true,
      callId: call.id,  // Store call ID for audio
      sourceType: call.source_type  // Store source type to check if audio exists
    });
    setShowContentModal(true);
  }, [t]);

  // Add row click listener to Grid.js table using stable ref
  useEffect(() => {
    const cardBody = cardBodyRef.current;
    if (!cardBody || calls.length === 0) return;

    const handleTableClick = (e) => {
      // Find the clicked row
      const row = e.target.closest('tr');
      if (!row) return;

      // Skip header row
      if (row.querySelector('th')) return;

      // Get the tbody
      const tbody = row.parentElement;
      if (!tbody || tbody.tagName !== 'TBODY') return;

      // Get row index
      const rowIndex = Array.from(tbody.children).indexOf(row);

      if (rowIndex >= 0 && rowIndex < calls.length) {
        handleRowClick(calls[rowIndex]);
      }
    };

    cardBody.addEventListener('click', handleTableClick);

    return () => {
      cardBody.removeEventListener('click', handleTableClick);
    };
  }, [calls, handleRowClick]);

  // Parse timestamp to seconds (00:19-00:21 -> 19)
  const parseTimestampToSeconds = useCallback((timestamp) => {
    if (!timestamp) return null;

    // Extract start time from "(00:19-00:21)" format
    const match = timestamp.match(/(\d+):(\d+)/);
    if (match) {
      const minutes = parseInt(match[1], 10);
      const seconds = parseInt(match[2], 10);
      return minutes * 60 + seconds;
    }
    return null;
  }, []);

  // Handle message click to seek audio
  const handleMessageClick = useCallback((timestamp) => {
    if (!wavesurfer || !timestamp) return;

    const seconds = parseTimestampToSeconds(timestamp);
    if (seconds !== null) {
      const duration = wavesurfer.getDuration();
      if (duration > 0) {
        // Seek to position (0-1 range)
        wavesurfer.seekTo(seconds / duration);
        // Auto-play after seeking
        if (!isPlaying) {
          wavesurfer.play();
        }
      }
    }
  }, [wavesurfer, isPlaying, parseTimestampToSeconds]);

  // Helper function to remove mention tags from text
  const removeMentionTags = useCallback((text) => {
    return text.replace(/<<[^>]+>>(.+?)<<\/[^>]+>>/g, '$1');
  }, []);

  // Render message text with mention highlights
  const renderMessageWithHighlights = useCallback((message) => {
    if (!message.mentions || message.mentions.length === 0) {
      return message.text;
    }

    const parts = [];
    let lastIndex = 0;

    // Sort mentions by start index
    const sortedMentions = [...message.mentions].sort((a, b) => a.startIndex - b.startIndex);

    sortedMentions.forEach((mention, idx) => {
      // Add text before mention
      const beforeText = message.originalText.substring(lastIndex, mention.startIndex);
      if (beforeText) {
        parts.push(<span key={`text-${idx}`}>{removeMentionTags(beforeText)}</span>);
      }

      // Add highlighted mention
      parts.push(
        <span
          key={`mention-${idx}`}
          style={{
            backgroundColor: mention.color + '50', // 50 = 30% alpha (more visible)
            borderRadius: '4px',
            padding: '2px 6px',
            fontWeight: '500'
          }}
          title={`${mention.columnName}: ${mention.text}`}
        >
          {mention.text}
        </span>
      );

      lastIndex = mention.endIndex;
    });

    // Add remaining text
    const afterText = message.originalText.substring(lastIndex);
    if (afterText) {
      parts.push(<span key="text-end">{removeMentionTags(afterText)}</span>);
    }

    return <>{parts}</>;
  }, [removeMentionTags]);

  // Parse transcription into chat messages - Universal parser for all formats
  // Also extracts mention tags: <<ColumnName>>text<</ColumnName>>
  const parseTranscription = useCallback((transcription) => {
    if (!transcription) return [];

    const trimmed = transcription.trim();

    // Helper function to extract mentions from text
    const extractMentions = (text) => {
      const mentions = [];
      // Match <<<ColumnName>>>text<<</ColumnName>>> (3 < in both tags)
      const mentionPattern = /<<<([^>]+)>>>(.+?)<<<\/\1>>>/g;
      let match;

      while ((match = mentionPattern.exec(text)) !== null) {
        const columnName = match[1];
        const mentionText = match[2];
        const startIndex = match.index;
        const endIndex = match.index + match[0].length;

        // Find column info
        const column = columns.find(col => col.column_name === columnName);

        mentions.push({
          columnName,
          text: mentionText,
          startIndex,
          endIndex,
          fullMatch: match[0],
          color: column?.color || '#3b82f6',
          icon: column?.icon || 'solar:tag-outline'
        });
      }

      return mentions;
    };

    // Helper function to remove mention tags from text
    const removeMentionTags = (text) => {
      // Remove <<<ColumnName>>>text<<</ColumnName>>> tags, keep only text
      return text.replace(/<<<[^>]+>>>(.+?)<<<\/[^>]+>>>/g, '$1');
    };

    // FORMAT 1: List of dicts - [{'speaker': 'Оператор', 'time': '00:19-00:21', 'text': 'Alo.'}, ...]
    if (trimmed.startsWith('[')) {
      try {
        const jsonData = JSON.parse(trimmed.replace(/'/g, '"'));
        return jsonData.map(item => ({
          speaker: item.speaker === 'Оператор' || item.speaker === 'Operator' || item.speaker === 'Менеджер' || item.speaker === 'Manager' || item.speaker === 'Бот' || item.speaker === 'Bot' ? 'operator' : 'client',
          text: item.text || '',
          timestamp: item.time ? `(${item.time})` : null
        }));
      } catch (e) {
        console.error('Failed to parse list format:', e);
      }
    }

    // FORMAT 2: Dict format - {'Оператор': ['(00:23-00:24) text', ...], 'Клиент': [...]}
    if (trimmed.startsWith('{')) {
      try {
        const jsonData = JSON.parse(trimmed.replace(/'/g, '"'));

        // Extract all messages with their timestamps
        const operatorMessages = jsonData['Оператор'] || jsonData['Operator'] || jsonData['Менеджер'] || jsonData['Manager'] || jsonData['Бот'] || jsonData['Bot'] || [];
        const clientMessages = jsonData['Клиент'] || jsonData['Client'] || [];

        // Parse each message and extract timestamp
        const parseMessage = (text, speaker) => {
          const match = text.match(/^\(([^)]+)\)\s*(.*)$/);
          if (match) {
            return {
              speaker: speaker,
              text: match[2],
              timestamp: `(${match[1]})`,
              time: match[1] // For sorting
            };
          }
          return {
            speaker: speaker,
            text: text,
            timestamp: null,
            time: '00:00-00:00'
          };
        };

        // Combine and sort by timestamp
        const allMessages = [
          ...operatorMessages.map(msg => parseMessage(msg, 'operator')),
          ...clientMessages.map(msg => parseMessage(msg, 'client'))
        ];

        // Sort by time
        allMessages.sort((a, b) => {
          const timeA = a.time.split('-')[0];
          const timeB = b.time.split('-')[0];
          return timeA.localeCompare(timeB);
        });

        return allMessages;
      } catch (e) {
        console.error('Failed to parse dict format:', e);
      }
    }

    // FORMAT 3: Plaintext - "Оператор (00:10-00:12): text\nКлиент (00:12-00:16): text"
    const lines = trimmed.split('\n');
    const messages = [];
    let currentSpeaker = null;
    let currentText = [];
    let currentTimestamp = null;

    lines.forEach(line => {
      const trimmedLine = line.trim();
      if (!trimmedLine) return;

      const operatorMatch = trimmedLine.match(/^(Оператор|Operator|Менеджер|Manager|Бот|Bot)((?:\s*\([^\)]+\))*)\s*:\s*(.*)$/);
      const clientMatch = trimmedLine.match(/^(Клиент|Client)((?:\s*\([^\)]+\))*)\s*:\s*(.*)$/);

      if (operatorMatch) {
        if (currentSpeaker && currentText.length > 0) {
          messages.push({
            speaker: currentSpeaker,
            text: currentText.join(' '),
            timestamp: currentTimestamp
          });
        }
        currentSpeaker = 'operator';
        currentTimestamp = operatorMatch[2] ? operatorMatch[2].trim() : null;
        currentText = [operatorMatch[3]];
      } else if (clientMatch) {
        if (currentSpeaker && currentText.length > 0) {
          messages.push({
            speaker: currentSpeaker,
            text: currentText.join(' '),
            timestamp: currentTimestamp
          });
        }
        currentSpeaker = 'client';
        currentTimestamp = clientMatch[2] ? clientMatch[2].trim() : null;
        currentText = [clientMatch[3]];
      } else {
        currentText.push(trimmedLine);
      }
    });

    if (currentSpeaker && currentText.length > 0) {
      messages.push({
        speaker: currentSpeaker,
        text: currentText.join(' '),
        timestamp: currentTimestamp
      });
    }

    // Extract mentions from all messages and clean text
    return messages.map(msg => {
      const mentions = extractMentions(msg.text);
      const cleanText = removeMentionTags(msg.text);

      return {
        ...msg,
        text: cleanText,
        originalText: msg.text, // Keep original with tags for debugging
        mentions: mentions
      };
    });
  }, [columns]);

  // Format time to MM:SS
  const formatTime = (seconds) => {
    if (!seconds || isNaN(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Initialize wavesurfer when modal opens with audio
  useEffect(() => {
    // Skip if modal is closed, no callId, no waveformRef, or source is Instagram (no audio)
    if (!showContentModal || !modalContent.callId || !waveformRef.current || modalContent.sourceType === 'instagram') {
      return;
    }

    let ws = null;
    let rafId = null;
    let blobUrl = null;  // Track blob URL for cleanup

    const initWavesurfer = async () => {
      setAudioLoading(true);

      try {
        // Create wavesurfer instance
        ws = WaveSurfer.create({
          container: waveformRef.current,
          waveColor: 'rgba(100, 116, 139, 0.3)',  // Lighter neutral color
          progressColor: '#148CEE',  // Custom blue
          cursorColor: '#148CEE',
          barWidth: 2,
          barRadius: 2,
          cursorWidth: 1,
          height: 50,  // Smaller height
          barGap: 2,
          responsive: false,
          backend: 'MediaElement',  // Use HTML5 audio for better format support (8kHz, MPEG v2.5)
          mediaControls: false
        });

        // Load audio from backend proxy with timeout
        // Use environment variable or detect from current URL
        let API_BASE_URL = import.meta.env.VITE_API_URL;

        // If not set, detect from current domain
        if (!API_BASE_URL) {
          const hostname = window.location.hostname;
          if (hostname === 'localhost' || hostname === '127.0.0.1') {
            API_BASE_URL = 'http://localhost:8000/api';
          } else {
            // Production: use api subdomain
            API_BASE_URL = 'http://api.xanavi-ai.uz:8000/api';
          }
        }

        // API_BASE_URL already includes /api, so just append the endpoint
        const audioUrl = `${API_BASE_URL}/calls/${modalContent.callId}/audio`;

        console.log('🎵 Fetching audio from:', audioUrl);

        // Fetch audio with Authorization header
        const authDataStr = localStorage.getItem('_DARKONE_AUTH_KEY_');
        const authData = authDataStr ? JSON.parse(authDataStr) : null;

        if (!authData || !authData.token) {
          throw new Error('No authentication token found');
        }

        // Add timeout for audio loading (30 seconds)
        const loadTimeout = setTimeout(() => {
          if (ws && !ws.isPlaying()) {
            console.error('⏱️ Audio loading timeout');
            ws.destroy();
            setAudioLoading(false);
            alert('Audio yuklanishda xatolik: Timeout (30s)');
          }
        }, 30000);

        try {
          // Fetch audio file with Authorization header
          console.log('🔑 Fetching with token:', authData.token.substring(0, 20) + '...');
          const response = await fetch(audioUrl, {
            headers: {
              'Authorization': `Bearer ${authData.token}`
            }
          });

          if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
          }

          // Create blob URL from response
          const audioBlob = await response.blob();
          blobUrl = URL.createObjectURL(audioBlob);
          console.log('✅ Created blob URL:', blobUrl);

          // Load blob URL into WaveSurfer
          await ws.load(blobUrl);
          clearTimeout(loadTimeout);
          console.log('✅ Audio loaded successfully');
        } catch (error) {
          clearTimeout(loadTimeout);
          throw error;
        }

        // Set up play/pause handler
        ws.on('play', () => setIsPlaying(true));
        ws.on('pause', () => setIsPlaying(false));
        ws.on('finish', () => {
          setIsPlaying(false);
          currentTimeRef.current = ws.getDuration();
          if (timeDisplayRef.current) {
            timeDisplayRef.current.textContent = `${formatTime(currentTimeRef.current)} / ${formatTime(ws.getDuration())}`;
          }
        });

        // Set up time tracking
        ws.on('ready', () => {
          const audioDuration = ws.getDuration();
          console.log('Audio ready, duration:', audioDuration);
          if (audioDuration && audioDuration > 0) {
            setDuration(audioDuration);
          }
        });

        ws.on('decode', () => {
          const audioDuration = ws.getDuration();
          console.log('Audio decoded, duration:', audioDuration);
          if (audioDuration && audioDuration > 0) {
            setDuration(audioDuration);
          }
        });

        // Update time during playback with RAF throttling - UPDATE DOM DIRECTLY
        ws.on('audioprocess', () => {
          if (rafId) return; // Skip if already scheduled

          rafId = requestAnimationFrame(() => {
            currentTimeRef.current = ws.getCurrentTime();

            // Update DOM directly without React re-render
            if (timeDisplayRef.current) {
              timeDisplayRef.current.textContent = `${formatTime(currentTimeRef.current)} / ${formatTime(ws.getDuration())}`;
            }

            // Also update duration if not set yet
            if (duration === 0) {
              const audioDuration = ws.getDuration();
              if (audioDuration && audioDuration > 0) {
                setDuration(audioDuration);
              }
            }
            rafId = null;
          });
        });

        ws.on('seek', () => {
          currentTimeRef.current = ws.getCurrentTime();
          if (timeDisplayRef.current) {
            timeDisplayRef.current.textContent = `${formatTime(currentTimeRef.current)} / ${formatTime(ws.getDuration())}`;
          }
        });

        setWavesurfer(ws);
        setAudioLoading(false);
      } catch (error) {
        console.error('❌ Error loading audio:', error);
        setAudioLoading(false);

        // Ignore abort errors (when modal is closed or ESC is pressed)
        if (error.name === 'AbortError' || error.message?.includes('aborted') || error.message?.includes('abort')) {
          console.log('Audio loading was cancelled');
          return;
        }

        // Show user-friendly error message for real errors
        let errorMessage = 'Audio yuklanishda xatolik';
        if (error.message) {
          if (error.message.includes('404')) {
            errorMessage = 'Audio topilmadi (404)';
          } else if (error.message.includes('Failed to fetch')) {
            errorMessage = 'Server bilan bog\'lanishda xatolik';
          } else if (error.message.includes('NetworkError')) {
            errorMessage = 'Internet ulanishida muammo';
          } else {
            errorMessage = `Audio xatosi: ${error.message}`;
          }
        }
        alert(errorMessage);
      }
    };

    initWavesurfer();

    // Cleanup on unmount or modal close
    return () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
      }
      if (ws) {
        try {
          // Stop playback first
          if (ws.isPlaying()) {
            ws.pause();
          }
          // Then destroy the instance
          ws.destroy();
        } catch (error) {
          console.error('Error destroying wavesurfer:', error);
        }
      }
      // Revoke blob URL to free memory
      if (blobUrl) {
        URL.revokeObjectURL(blobUrl);
        console.log('🗑️ Revoked blob URL');
      }
      setWavesurfer(null);
      setIsPlaying(false);
      currentTimeRef.current = 0;
      setDuration(0);
    };
  }, [showContentModal, modalContent.callId, modalContent.sourceType]);

  // Handle play/pause
  const handlePlayPause = () => {
    if (wavesurfer) {
      wavesurfer.playPause();
    }
  };

  // Handle modal close - stop audio and cleanup
  const handleModalClose = useCallback(() => {
    // Stop and destroy wavesurfer
    if (wavesurfer) {
      try {
        if (wavesurfer.isPlaying()) {
          wavesurfer.pause();
        }
        wavesurfer.destroy();
      } catch (error) {
        console.error('Error cleaning up wavesurfer:', error);
      }
      setWavesurfer(null);
      setIsPlaying(false);
      currentTimeRef.current = 0;
      setDuration(0);
    }

    setShowContentModal(false);
  }, [wavesurfer]);

  // Build column definitions for Grid.js
  const getGridColumns = useCallback(() => {
    const gridColumns = [
      { name: t('calls.id'), width: '60px' },
      { name: t('calls.phone'), width: '130px' },
      { name: t('calls.operator'), width: '150px' },
      { name: t('calls.createdAt'), width: '160px' },
    ];

    // Add dynamic columns (only visible columns) with truncation
    // Also store column summaries for tooltip initialization
    const columnSummaries = [];

    columns.forEach(column => {
      const isVisible = activeFilters?.columnVisibility?.[column.column_name] !== false;
      if (isVisible) {
        // Select summary based on current language
        const currentLang = i18n.language || 'en';
        let summary = column.summary_en; // default to English
        if (currentLang.startsWith('ru')) {
          summary = column.summary_ru || column.summary_en;
        } else if (currentLang.startsWith('uz')) {
          summary = column.summary_uz || column.summary_en;
        }

        columnSummaries.push({
          title: column.title,
          summary: summary
        });

        gridColumns.push({
          name: column.title,
          width: '120px',
          formatter: (cell) => {
            const text = String(cell || '-');
            return h('div', {
              className: 'cell-truncate',
              title: text
            }, text);
          }
        });
      }
    });

    // Store summaries for useEffect
    gridColumns.columnSummaries = columnSummaries;

    // Add quality score columns (if visible in filters)
    const qualityColumns = [
      { key: 'total_score', name: t('quality.totalScore', 'Total Score'), width: '100px' },
      { key: 'opening_score', name: t('quality.opening', 'Opening'), width: '90px' },
      { key: 'discovery_score', name: t('quality.discovery', 'Discovery'), width: '95px' },
      { key: 'presentation_score', name: t('quality.presentation', 'Presentation'), width: '105px' },
      { key: 'objection_score', name: t('quality.objection', 'Objection'), width: '95px' },
      { key: 'closing_score', name: t('quality.closing', 'Closing'), width: '85px' }
    ];

    qualityColumns.forEach(qCol => {
      const isVisible = activeFilters?.columnVisibility?.[qCol.key] !== false;
      if (isVisible) {
        gridColumns.push({
          name: qCol.name,
          width: qCol.width,
          formatter: (cell) => {
            if (cell === null || cell === undefined) {
              return h('div', { style: { color: '#999', fontSize: '12px' } }, '-');
            }
            // Color code based on score (assuming 0-10 or 0-100 scale)
            const score = parseFloat(cell);
            let color = '#666';
            if (score >= 80 || score >= 8) color = '#28a745'; // Green for high scores
            else if (score >= 60 || score >= 6) color = '#ffc107'; // Yellow for medium
            else if (score > 0) color = '#dc3545'; // Red for low scores

            return h('div', {
              style: { fontSize: '13px', fontWeight: '500', color: color }
            }, String(cell));
          }
        });
      }
    });

    // Add token count before transcription
    gridColumns.push({
      name: 'Tokens',
      width: '120px',
      formatter: (cell) => {
        const text = String(cell || '-');
        return h('div', {
          style: { fontSize: '12px', color: '#666' }
        }, text);
      }
    });

    // Add transcription at the end with truncation
    gridColumns.push({
      name: t('calls.transcription'),
      formatter: (cell) => {
        const text = String(cell || 'No transcription');
        return h('div', {
          className: 'cell-truncate',
          title: text
        }, text);
      }
    });

    return gridColumns;
  }, [columns, activeFilters, t]);

  // Format call data for Grid.js
  const formatCallData = useCallback((call) => {
    const dateObj = new Date(call.created_at);
    const formattedDate = dateObj.toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Tashkent'
    });

    // Format contact based on source type
    const contactDisplay = call.source_type === 'instagram'
      ? (call.phone_number ? `@${call.phone_number}` : 'N/A')
      : (call.phone_number || 'N/A');

    const row = [
      call.id,
      contactDisplay,
      call.operator_name || '-',
      formattedDate,
    ];

    // Add dynamic column values (only visible columns)
    columns.forEach(column => {
      const isVisible = activeFilters?.columnVisibility?.[column.column_name] !== false;
      if (isVisible) {
        const value = call.dynamic_columns?.[column.column_name];
        const displayValue = value || '-';
        row.push(displayValue);
      }
    });

    // Add quality score columns (only visible columns)
    const qualityScoreKeys = ['total_score', 'opening_score', 'discovery_score', 'presentation_score', 'objection_score', 'closing_score'];
    qualityScoreKeys.forEach(key => {
      const isVisible = activeFilters?.columnVisibility?.[key] !== false;
      if (isVisible) {
        const value = call.quality?.[key];
        row.push(value !== null && value !== undefined ? value : null);
      }
    });

    // Add token count
    row.push(call.token_count || '-');

    // Add transcription at the end
    const transcriptionPreview = call.transcription
      ? (call.transcription.substring(0, 100) + (call.transcription.length > 100 ? '...' : ''))
      : 'No transcription';
    row.push(transcriptionPreview);

    return row;
  }, [columns, activeFilters]);

  // Format calls data for Grid.js
  const gridData = useMemo(() => {
    console.log('🔄 Computing gridData from calls:', calls);
    console.log('   columns.length:', columns.length);
    console.log('   calls.length:', calls.length);
    const result = calls.map(formatCallData);
    console.log('   gridData result:', result);
    return result;
  }, [calls, formatCallData]);

  // Memoize grid columns to prevent re-renders
  const gridColumns = useMemo(() => getGridColumns(), [getGridColumns]);

  // Initialize tooltips for column headers
  useEffect(() => {
    let tooltipList = [];
    let attempts = 0;
    const maxAttempts = 5;

    const initTooltips = () => {
      attempts++;

      if (!gridColumns.columnSummaries) {
        return;
      }

      // Find all th elements in Grid.js table
      const table = cardBodyRef.current?.querySelector('table');
      if (!table) {
        if (attempts < maxAttempts) {
          setTimeout(initTooltips, 200);
        }
        return;
      }

      const thElements = table.querySelectorAll('thead th');
      console.log('🔍 Tooltip Debug:', {
        totalHeaders: thElements.length,
        headerTexts: Array.from(thElements).map(th => th.textContent),
        summaries: gridColumns.columnSummaries.length
      });

      // Check if table is fully rendered (has data rows)
      const rows = table.querySelectorAll('tbody tr');
      if (rows.length === 0 && attempts < maxAttempts) {
        setTimeout(initTooltips, 200);
        return;
      }

      // DON'T dispose tooltips - just update them if needed
      // Only dispose if element no longer exists

      // Start from index 4 (skip ID, Phone, Operator, Date)
      const startIndex = 4;

      gridColumns.columnSummaries.forEach((colInfo, index) => {
        const thElement = thElements[startIndex + index];
        if (thElement && colInfo.summary) {
          // Check if tooltip already initialized on this element
          const existingTooltip = tooltipList.find(t => t._element === thElement);

          if (existingTooltip) {
            // Update existing tooltip title
            thElement.setAttribute('title', colInfo.summary);
          } else {
            // Create new tooltip
            thElement.setAttribute('data-bs-toggle', 'tooltip');
            thElement.setAttribute('data-bs-placement', 'top');
            thElement.setAttribute('title', colInfo.summary);
            thElement.style.borderBottom = '1px dotted #999';
            thElement.style.cursor = 'help';

            const tooltip = new Tooltip(thElement, {
              trigger: 'hover focus',
              delay: { show: 200, hide: 100 }
            });
            tooltipList.push(tooltip);
          }
        }
      });

      console.log('✅ Initialized', tooltipList.length, 'tooltips');
    };

    // Start initialization after a short delay
    const timer = setTimeout(initTooltips, 300);

    return () => {
      clearTimeout(timer);
      tooltipList.forEach(tooltip => tooltip.dispose());
    };
  }, [gridData, gridColumns]);

  if (loading) {
    return (
      <Card>
        <CardBody>
          <div className="text-center py-4">
            <div className="spinner-border text-primary" role="status">
              <span className="visually-hidden">{t('calls.loading')}</span>
            </div>
            <p className="mt-2 text-muted">{t('calls.loading')}</p>
          </div>
        </CardBody>
      </Card>
    );
  }

  return (
    <>
      {/* Page Title */}
      <Row>
        <Col xs={12}>
          <div className="page-title-box">
            <div>
              <h4 className="mb-0">{t('menu.calls')}</h4>
              <ol className="breadcrumb mb-0">
                <li className="breadcrumb-item">
                  <Link to="/dashboards">{t('menu.dashboard')}</Link>
                </li>
                <div
                  className="mx-1"
                  style={{
                    height: 24,
                  }}
                >
                  <IconifyIcon icon="bx:chevron-right" height={16} width={16} />
                </div>
                <li className="breadcrumb-item active">{t('menu.calls')}</li>
              </ol>
            </div>
          </div>
        </Col>
      </Row>

      <Card>
        <CardHeader>
          <div className="d-flex justify-content-between align-items-center">
            {/* Stats and Columns Filter - Left side */}
            <div className="d-flex align-items-center gap-2">
              <p className="text-muted mb-0">
                All calls: {t('calls.total')}: {totalCalls} {t('calls.calls')} / {operators.length} active speakers
                {(activeFilters || timeFilter !== 'all_time' || searchQuery || operatorId) && (
                  <Badge
                    bg="primary"
                    className="ms-2"
                    style={{ cursor: 'pointer' }}
                    onClick={handleResetFilters}
                    title={t('calls.resetFilters') || 'Reset all filters'}
                  >
                    <i className="bx bx-filter-alt me-1"></i>
                    {t('calls.filterActive')}
                    <i className="bx bx-x ms-1"></i>
                  </Badge>
                )}
              </p>

              {/* Columns Filter Button */}
              <Button
                variant="outline-secondary"
                size="sm"
                onClick={toggleColumnsDropdown}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  whiteSpace: 'nowrap',
                  position: 'relative'
                }}
              >
                <IconifyIcon icon="mdi:table-column" width={16} height={16} />
                {t('filters.columns')}
                {(() => {
                  const hiddenCount = Object.values(activeFilters?.columnVisibility || {}).filter(v => !v).length;
                  return hiddenCount > 0 && (
                    <Badge
                      bg="primary"
                      pill
                      style={{
                        fontSize: '0.65rem',
                        padding: '2px 6px',
                        marginLeft: '4px'
                      }}
                    >
                      {hiddenCount}
                    </Badge>
                  );
                })()}
              </Button>

              {/* Source Filter Button */}
              <Button
                variant="outline-secondary"
                size="sm"
                onClick={toggleSourceFilterDropdown}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  whiteSpace: 'nowrap',
                  position: 'relative'
                }}
              >
                <IconifyIcon icon="mdi:filter-outline" width={16} height={16} />
                {t('filters.filter')}
              </Button>
            </div>

            {/* Export button - Right side */}
            <Button
              variant="outline-secondary"
              size="sm"
              onClick={handleExport}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}
            >
              <IconifyIcon icon="solar:download-outline" width={18} height={18} />
              {t('common.export')}
            </Button>
          </div>
        </CardHeader>
        <CardBody ref={cardBodyRef}>
        {console.log('🎨 Render check:', { columnsLength: columns.length, callsLength: calls.length, loadingCalls })}

        {loadingCalls ? (
          <div className="text-center py-4">
            <div className="spinner-border text-primary" role="status">
              <span className="visually-hidden">{t('calls.loading')}</span>
            </div>
          </div>
        ) : calls.length > 0 ? (
          <>
            <div style={{ maxHeight: '600px', overflow: 'auto' }}>
              <Grid
                key={`${i18n.language}-${columns.length}`}
                ref={gridRef}
                columns={gridColumns}
                data={gridData}
                pagination={false}
                search={false}
                sort={false}
                fixedHeader={false}
                className={{
                  table: 'table table-bordered table-hover'
                }}
              />
            </div>

            {/* Custom Pagination */}
            <div className="d-flex justify-content-between align-items-center mt-3">
              <div>
                {t('common.showing')} {((currentPage - 1) * 50) + 1} {t('common.to')} {Math.min(currentPage * 50, totalCalls)} {t('common.of')} {totalCalls} {t('common.results')}
              </div>
              <div>
                <Button
                  variant="outline-primary"
                  size="sm"
                  className="me-2"
                  disabled={currentPage === 1}
                  onClick={() => handlePageChange(currentPage - 1)}
                >
                  {t('common.previous')}
                </Button>
                <span className="mx-2">
                  {t('common.page')} {currentPage} {t('common.of')} {Math.ceil(totalCalls / 50)}
                </span>
                <Button
                  variant="outline-primary"
                  size="sm"
                  disabled={currentPage >= Math.ceil(totalCalls / 50)}
                  onClick={() => handlePageChange(currentPage + 1)}
                >
                  {t('common.next')}
                </Button>
              </div>
            </div>
          </>
        ) : (
          <div className="text-center py-4">
            <p className="text-muted">{t('calls.noData')}</p>
          </div>
        )}
      </CardBody>
      </Card>

      {/* Source Filter Dropdown */}
      <SourceFilterDropdown
        show={showSourceFilterDropdown}
        onClose={() => setShowSourceFilterDropdown(false)}
        anchorEl={sourceFilterAnchorEl}
        onApplyFilter={handleApplySourceFilter}
        initialSourceTypes={activeFilters?.sourceTypes}
      />

      {/* Columns Dropdown */}
      <ColumnsDropdown
        show={showColumnsDropdown}
        onClose={() => setShowColumnsDropdown(false)}
        anchorEl={columnsAnchorEl}
        columns={columns}
        operators={operators}
        onApplyFilter={handleApplyColumnsFilter}
        initialColumnVisibility={activeFilters?.columnVisibility}
        initialColumnFilters={activeFilters?.columnFilters}
      />

      {/* Transcription Chat Modal */}
      <Modal show={showContentModal} onHide={handleModalClose} size="md" centered contentClassName="rounded-modal">
        <Modal.Body style={{ maxHeight: '70vh', overflowY: 'auto', padding: '20px', paddingBottom: '40px', background: 'var(--bs-body-bg)' }}>
          {/* Audio Player - Only show for phone calls, not Instagram chats */}
          {modalContent.callId && modalContent.sourceType !== 'instagram' && (
            <div className="audio-player-container" style={{
              position: 'sticky',
              top: '-20px',
              background: 'var(--bs-body-bg)',
              zIndex: 10,
              paddingTop: '20px',
              paddingBottom: '20px',
              marginTop: '-20px',
              marginBottom: '0'
            }}>
              {/* Title and Action Buttons */}
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '12px'
              }}>
                <div style={{
                  fontSize: '16px',
                  fontWeight: '500',
                  color: 'var(--bs-body-color)'
                }}>
                  Recording - {modalContent.contact || 'N/A'}
                </div>

                {/* Action Buttons */}
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  {/* Copy Transcription Icon */}
                  <div style={{ position: 'relative' }}>
                    <button
                      onClick={() => {
                        // Format transcription for copy
                        const messages = parseTranscription(modalContent.content);
                        const formattedText = messages.map(msg => {
                          const speaker = msg.speaker === 'operator' ? 'Operator' : 'Caller';
                          const timestamp = msg.timestamp ? msg.timestamp.replace(/[()]/g, '') : '';
                          return `${timestamp} ${speaker}\n${msg.text}`;
                        }).join('\n\n');

                        navigator.clipboard.writeText(formattedText);

                        // Show tooltip
                        setShowCopyTooltip(true);
                        setTimeout(() => setShowCopyTooltip(false), 2000);
                      }}
                      style={{
                        width: '30px',
                        height: '30px',
                        border: 'none',
                        background: 'transparent',
                        color: '#787B84',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        transition: 'all 0.2s',
                        padding: 0
                      }}
                      title="Copy transcription"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 19 19" fill="none">
                        <path fillRule="evenodd" clipRule="evenodd" d="M7.125 0C8.31929 0 9.48236 0.108571 10.5911 0.233429C11.4689 0.33462 12.2879 0.730246 12.9119 1.35578C13.536 1.98131 13.9297 2.79984 14.0288 3.67786V3.68193C14.0686 4.04021 14.1048 4.40438 14.1374 4.77443C14.5128 4.80881 14.8838 4.84681 15.2502 4.88843C16.1522 4.9925 16.9937 5.39906 17.635 6.04182C18.2762 6.68459 18.6809 7.52564 18.7829 8.42786V8.43329C18.8996 9.51629 19 10.6563 19 11.8289C19 13.0028 18.8996 14.1414 18.7829 15.2258V15.2299C18.6809 16.1321 18.2762 16.9731 17.635 17.6159C16.9937 18.2587 16.1535 18.6652 15.2516 18.7693H15.2489C14.1591 18.8914 13.0109 19 11.8289 19C10.6481 19 9.49864 18.8914 8.40886 18.7693C7.50688 18.6652 6.6654 18.2587 6.02411 17.6159C5.38283 16.9731 4.9782 16.1321 4.87621 15.2299V15.2258C4.83623 14.8611 4.80004 14.496 4.76764 14.1306C4.39307 14.0962 4.02348 14.0582 3.65886 14.0166H3.6575C2.77972 13.9154 1.96213 13.5198 1.33807 12.8942C0.714018 12.2687 0.320327 11.4502 0.221214 10.5721V10.5681C0.100429 9.46471 0 8.30979 0 7.125C0 5.94021 0.101786 4.78529 0.219857 3.68057V3.67786C0.318802 2.79919 0.712757 1.98003 1.33738 1.35417C1.962 0.728317 2.78038 0.332748 3.65886 0.232071H3.66157C4.769 0.109929 5.93071 0 7.125 0ZM11.6076 4.66043L11.8289 4.65907L11.6076 4.66043ZM15.0589 6.574C15.5791 6.63465 16.0635 6.86947 16.4333 7.24029C16.8031 7.61112 17.0367 8.09614 17.0959 8.6165C17.2099 9.68186 17.3036 10.7499 17.3036 11.8289C17.3036 12.9091 17.2099 13.9759 17.0959 15.0426C17.0367 15.5629 16.8031 16.048 16.4333 16.4188C16.0635 16.7896 15.5791 17.0244 15.0589 17.0851C13.984 17.2045 12.9132 17.3036 11.8289 17.3036C10.7445 17.3036 9.67371 17.2045 8.60021 17.0851C8.07977 17.0247 7.59506 16.79 7.22495 16.4192C6.85484 16.0483 6.62111 15.5631 6.56179 15.0426C6.43526 13.9758 6.3664 12.903 6.3555 11.8289C6.3555 10.7499 6.44779 9.68186 6.56179 8.61514C6.62105 8.09478 6.85458 7.60976 7.22442 7.23894C7.59426 6.86811 8.07865 6.63329 8.59886 6.57264C9.67507 6.45457 10.7459 6.3555 11.8289 6.3555C12.9132 6.3555 13.9867 6.45321 15.0589 6.574Z" fill="currentColor"/>
                      </svg>
                    </button>

                    {/* Copy Tooltip */}
                    {showCopyTooltip && (
                      <div style={{
                        position: 'absolute',
                        top: '100%',
                        left: '50%',
                        transform: 'translateX(-50%)',
                        marginTop: '8px',
                        padding: '6px 12px',
                        background: 'rgba(30, 41, 59, 0.95)',
                        color: 'var(--bs-body-color)',
                        borderRadius: '6px',
                        fontSize: '12px',
                        fontWeight: '500',
                        whiteSpace: 'nowrap',
                        zIndex: 1000,
                        animation: 'fadeInDown 0.2s ease-in-out',
                        border: '1px solid rgba(255, 255, 255, 0.1)'
                      }}>
                        Copied!
                        <div style={{
                          position: 'absolute',
                          bottom: '100%',
                          left: '50%',
                          transform: 'translateX(-50%)',
                          width: 0,
                          height: 0,
                          borderLeft: '4px solid transparent',
                          borderRight: '4px solid transparent',
                          borderBottom: '4px solid rgba(30, 41, 59, 0.95)'
                        }} />
                      </div>
                    )}
                  </div>

                  {/* Download Icon */}
                  <button
                    onClick={async () => {
                      try {
                        // Fetch audio URL from backend
                        const API_BASE_URL = import.meta.env.VITE_API_URL ||
                          (window.location.hostname === 'localhost' ? 'http://localhost:8000/api' : 'http://api.xanavi-ai.uz:8000/api');
                        const audioUrl = `${API_BASE_URL}/calls/${modalContent.callId}/audio`;

                        // Get auth token
                        const authDataStr = localStorage.getItem('_DARKONE_AUTH_KEY_');
                        const authData = authDataStr ? JSON.parse(authDataStr) : null;

                        if (!authData || !authData.token) {
                          alert('Authentication required');
                          return;
                        }

                        // Fetch the audio file
                        const response = await fetch(audioUrl, {
                          headers: {
                            'Authorization': `Bearer ${authData.token}`
                          }
                        });

                        if (!response.ok) {
                          throw new Error('Failed to download audio');
                        }

                        // Create blob and download
                        const blob = await response.blob();
                        const blobUrl = URL.createObjectURL(blob);
                        const link = document.createElement('a');
                        link.href = blobUrl;
                        link.download = `recording_${modalContent.contact}.mp3`;
                        document.body.appendChild(link);
                        link.click();
                        document.body.removeChild(link);
                        URL.revokeObjectURL(blobUrl);
                      } catch (error) {
                        console.error('Download error:', error);
                        alert('Failed to download audio');
                      }
                    }}
                    disabled={audioLoading || !wavesurfer}
                    style={{
                      width: '30px',
                      height: '30px',
                      border: 'none',
                      background: 'transparent',
                      color: '#787B84',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: audioLoading || !wavesurfer ? 'not-allowed' : 'pointer',
                      opacity: audioLoading || !wavesurfer ? 0.6 : 1,
                      transition: 'all 0.2s',
                      padding: 0
                    }}
                    title="Download"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 19 19" fill="none">
                      <path d="M9.19565 1.5V12.125M9.19565 12.125L12.8478 8.375M9.19565 12.125L5.54348 8.375M2.5 11.5V14C2.5 14.663 2.75652 15.2989 3.21313 15.7678C3.66974 16.2366 4.28904 16.5 4.93478 16.5H14.0652C14.711 16.5 15.3303 16.2366 15.7869 15.7678C16.2435 15.2989 16.5 14.663 16.5 14V11.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  </button>

                  {/* Play/Pause Button */}
                  <button
                    onClick={handlePlayPause}
                    disabled={audioLoading || !wavesurfer}
                    style={{
                      minWidth: '90px',
                      height: '36px',
                      borderRadius: '18px',
                      border: 'none',
                      background: '#3b82f6',
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      cursor: audioLoading || !wavesurfer ? 'not-allowed' : 'pointer',
                      fontSize: '14px',
                      fontWeight: '500',
                      opacity: audioLoading || !wavesurfer ? 0.6 : 1,
                      transition: 'all 0.2s',
                      padding: '0 16px'
                    }}
                  >
                    {audioLoading ? (
                      <>
                        <div className="spinner-border spinner-border-sm" role="status" style={{ width: '14px', height: '14px' }}>
                          <span className="visually-hidden">Loading...</span>
                        </div>
                        <span>Loading</span>
                      </>
                    ) : isPlaying ? (
                      <>
                        <span style={{ fontSize: '16px' }}>⏸</span>
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <span style={{ fontSize: '16px' }}>▶</span>
                        <span>Play</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Waveform */}
              <div style={{
                background: 'rgba(30, 41, 59, 0.5)',
                borderRadius: '12px',
                padding: '16px',
                position: 'relative'
              }}>
                <div
                  ref={waveformRef}
                  style={{
                    width: '100%',
                    opacity: audioLoading ? 0.5 : 1
                  }}
                />
              </div>

              {/* Time Display - Outside */}
              <div
                ref={timeDisplayRef}
                style={{
                  color: 'rgba(255, 255, 255, 0.5)',
                  fontSize: '12px',
                  fontWeight: '400',
                  textAlign: 'right',
                  marginTop: '8px'
                }}
              >
                0:00
              </div>

              {/* Column Values Pills */}
              {modalContent.callId && (() => {
                // Find the call from calls array
                const currentCall = calls.find(c => c.id === modalContent.callId);
                console.log('🔍 Pills Debug:', {
                  callId: modalContent.callId,
                  currentCall,
                  columns: columns.length,
                  callKeys: currentCall ? Object.keys(currentCall) : [],
                  fullCall: currentCall
                });
                if (!currentCall) return null;

                // Filter columns exactly like in the table:
                // 1. Only active columns
                // 2. Only visible columns (check activeFilters.columnVisibility)
                // 3. Must have a value
                const filteredColumns = columns.filter(col => {
                  // Check if column is active
                  if (!col.is_active) return false;

                  // Check if column is visible (same logic as table)
                  const isVisible = activeFilters?.columnVisibility?.[col.column_name] !== false;
                  if (!isVisible) return false;

                  // Check if this call has a value for this column
                  const value = currentCall.dynamic_columns?.[col.column_name];
                  const hasValue = value !== null && value !== undefined && value !== '' && value !== '-';

                  console.log(`  Column ${col.column_name}:`, { is_active: col.is_active, isVisible, value, hasValue });
                  return hasValue;
                });

                console.log('  Filtered columns:', filteredColumns.length);

                return (
                  <div style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '8px',
                    marginTop: '16px'
                  }}>
                    {filteredColumns.map(col => {
                      // Get the value for this column
                      const value = currentCall.dynamic_columns?.[col.column_name];

                      return (
                        <OverlayTrigger
                          key={col.id}
                          placement="top"
                          overlay={<BSTooltip>{col.title}</BSTooltip>}
                        >
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '8px',
                              backgroundColor: col.color || '#3b82f6',
                              borderRadius: '20px',
                              padding: '6px 16px',
                              fontSize: '14px',
                              fontWeight: '500',
                              color: 'white',
                              cursor: 'help'
                            }}
                          >
                            {col.icon && (
                              <IconifyIcon icon={col.icon} width={18} height={18} />
                            )}
                            <span>{value}</span>
                          </div>
                        </OverlayTrigger>
                      );
                    })}

                    {/* Quality Score Pills */}
                    {currentCall.quality && (() => {
                      const qualityScores = [
                        { key: 'total_score', label: t('quality.totalScore', 'Total Score'), icon: 'mdi:star', color: '#f59e0b' },
                        { key: 'opening_score', label: t('quality.opening', 'Opening'), icon: 'mdi:door-open', color: '#10b981' },
                        { key: 'discovery_score', label: t('quality.discovery', 'Discovery'), icon: 'mdi:lightbulb', color: '#3b82f6' },
                        { key: 'presentation_score', label: t('quality.presentation', 'Presentation'), icon: 'mdi:presentation', color: '#8b5cf6' },
                        { key: 'objection_score', label: t('quality.objection', 'Objection'), icon: 'mdi:alert-circle', color: '#ef4444' },
                        { key: 'closing_score', label: t('quality.closing', 'Closing'), icon: 'mdi:check-circle', color: '#06b6d4' }
                      ];

                      return qualityScores.map(qs => {
                        const value = currentCall.quality[qs.key];
                        const isVisible = activeFilters?.columnVisibility?.[qs.key] !== false;

                        if (!isVisible || value === null || value === undefined) return null;

                        return (
                          <OverlayTrigger
                            key={qs.key}
                            placement="top"
                            overlay={<BSTooltip>{qs.label}</BSTooltip>}
                          >
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                backgroundColor: qs.color,
                                borderRadius: '20px',
                                padding: '6px 16px',
                                fontSize: '14px',
                                fontWeight: '600',
                                color: 'white',
                                cursor: 'help'
                              }}
                            >
                              <IconifyIcon icon={qs.icon} width={18} height={18} />
                              <span>{value}</span>
                            </div>
                          </OverlayTrigger>
                        );
                      });
                    })()}
                  </div>
                );
              })()}
            </div>
          )}
          {modalContent.isChat ? (
            <div className="transcription-container" style={{
              background: 'rgba(30, 41, 59, 0.3)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '12px',
              padding: '20px',
              paddingBottom: '30px'
            }}>
              {parseTranscription(modalContent.content).map((message, index) => (
                <div
                  key={index}
                  onClick={() => handleMessageClick(message.timestamp)}
                  style={{
                    display: 'flex',
                    gap: '12px',
                    marginBottom: '16px',
                    cursor: message.timestamp && wavesurfer ? 'pointer' : 'default',
                    padding: '8px',
                    borderRadius: '6px',
                    transition: 'background 0.2s'
                  }}
                  onMouseEnter={(e) => {
                    if (message.timestamp && wavesurfer) {
                      e.currentTarget.style.background = 'rgba(255, 255, 255, 0.05)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'transparent';
                  }}
                >
                  {/* Timestamp with icons */}
                  <div style={{
                    fontSize: '12px',
                    color: 'rgba(255, 255, 255, 0.5)',
                    minWidth: '60px',
                    marginTop: '2px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px'
                  }}>
                    <div>
                      {message.timestamp ? message.timestamp.replace(/[()]/g, '').split('-')[0] : ''}
                    </div>
                    {/* Mention icons */}
                    {message.mentions && message.mentions.length > 0 && (
                      <div style={{
                        display: 'flex',
                        gap: '4px',
                        flexWrap: 'wrap'
                      }}>
                        {message.mentions.map((mention, idx) => (
                          <div
                            key={idx}
                            style={{
                              width: '20px',
                              height: '20px',
                              borderRadius: '4px',
                              backgroundColor: mention.color,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: 'white',
                              fontSize: '10px'
                            }}
                            title={`${mention.columnName}: ${mention.text}`}
                          >
                            <IconifyIcon icon={mention.icon} width={12} height={12} />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Speaker and Text */}
                  <div style={{ flex: 1 }}>
                    <div style={{
                      fontSize: '14px',
                      fontWeight: '600',
                      color: message.speaker === 'operator' ? '#10b981' : '#3b82f6',
                      marginBottom: '4px'
                    }}>
                      {message.speaker === 'operator' ? 'Operator' : 'Caller'}
                    </div>
                    <div style={{
                      fontSize: '14px',
                      color: 'var(--bs-body-color)',
                      lineHeight: '1.5'
                    }}>
                      {renderMessageWithHighlights(message)}
                    </div>
                  </div>
                </div>
              ))}
              {parseTranscription(modalContent.content).length === 0 && (
                <div className="text-center text-muted py-4">
                  <p>No transcription available</p>
                </div>
              )}
            </div>
          ) : (
            <div style={{ whiteSpace: 'pre-wrap', wordWrap: 'break-word' }}>
              {modalContent.content}
            </div>
          )}
        </Modal.Body>
      </Modal>

      {/* CSS for clickable rows and chat styling */}
      <style>{`
        @keyframes fadeInDown {
          from {
            opacity: 0;
            transform: translateX(-50%) translateY(-4px);
          }
          to {
            opacity: 1;
            transform: translateX(-50%) translateY(0);
          }
        }
        .rounded-modal {
          border-radius: 20px !important;
          overflow: hidden;
        }
        .gridjs-table tbody tr {
          cursor: pointer;
          transition: background-color 0.2s ease;
          height: 38px !important;
        }
        .gridjs-table tbody tr:hover {
          background-color: rgba(0, 123, 255, 0.05);
        }
        .gridjs-table td {
          padding: 4px 10px !important;
          text-align: left !important;
          vertical-align: middle !important;
          height: 38px !important;
          max-height: 38px !important;
        }
        .gridjs-table th {
          padding: 6px 10px !important;
          text-align: left !important;
        }
        .cell-truncate {
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
          text-overflow: ellipsis;
          line-height: 1.4em;
          max-height: 2.8em;
          word-break: break-word;
        }
        .chat-container {
          padding: 0;
        }
        .chat-container .chat-bubble {
          padding: 8px 12px !important;
          box-shadow: 0 2px 4px rgba(0,0,0,0.1);
          border-radius: 8px;
        }
        .chat-container .alert-success {
          background-color: #d1e7dd;
          border-color: #badbcc;
          color: #0f5132;
        }
        .chat-container .alert-info {
          background-color: #cfe2ff;
          border-color: #b6d4fe;
          color: #084298;
        }
        .audio-play-btn:not(:disabled):hover {
          opacity: 0.85;
          transform: scale(1.05);
        }
        .audio-play-btn:not(:disabled):active {
          transform: scale(0.95);
        }
      `}</style>
    </>
  );
};

export default CallsTable;
