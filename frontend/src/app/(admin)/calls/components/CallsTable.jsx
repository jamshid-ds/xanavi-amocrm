import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Grid } from 'gridjs-react';
import { h } from 'gridjs';
import { Card, CardBody, CardHeader, Badge, Button, Modal, Row, Col, Tooltip as BSTooltip } from 'react-bootstrap';
import { getCalls, getColumns, exportCalls, getOperators } from '@/services/api';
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
      setCalls(data.data);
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

  // Parse transcription into chat messages - Universal parser for all formats
  const parseTranscription = useCallback((transcription) => {
    if (!transcription) return [];

    const trimmed = transcription.trim();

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

    return messages;
  }, []);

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
          progressColor: '#3b82f6',  // Primary blue
          cursorColor: '#3b82f6',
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

      // Check if table is fully rendered (has data rows)
      const rows = table.querySelectorAll('tbody tr');
      if (rows.length === 0 && attempts < maxAttempts) {
        setTimeout(initTooltips, 200);
        return;
      }

      // Clear any existing tooltips
      tooltipList.forEach(tooltip => tooltip.dispose());
      tooltipList = [];

      // Start from index 3 (skip ID, Phone, Created At)
      const startIndex = 3;

      gridColumns.columnSummaries.forEach((colInfo, index) => {
        const thElement = thElements[startIndex + index];
        if (thElement && colInfo.summary) {
          // Add tooltip attributes
          thElement.setAttribute('data-bs-toggle', 'tooltip');
          thElement.setAttribute('data-bs-placement', 'top');
          thElement.setAttribute('title', colInfo.summary);
          thElement.style.borderBottom = '1px dotted #999';

          // Initialize Bootstrap tooltip
          const tooltip = new Tooltip(thElement, {
            trigger: 'hover focus',
            delay: { show: 200, hide: 100 }
          });
          tooltipList.push(tooltip);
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
      <Modal show={showContentModal} onHide={handleModalClose} size="lg" centered>
        <Modal.Header closeButton style={{ borderBottom: 'none', paddingBottom: '10px' }}>
          <div style={{ width: '100%' }}>
            <Modal.Title>{modalContent.title}</Modal.Title>

            {/* Audio Player - Only show for phone calls, not Instagram chats */}
            {modalContent.callId && modalContent.sourceType !== 'instagram' && (
              <div className="audio-player-container" style={{ marginTop: '15px' }}>
                <div className="audio-controls" style={{
                  background: 'var(--bs-body-bg)',
                  border: '1px solid var(--bs-border-color)',
                  borderRadius: '8px',
                  padding: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px'
                }}>
                  {/* Play/Pause Button */}
                  <button
                    onClick={handlePlayPause}
                    disabled={audioLoading || !wavesurfer}
                    className="audio-play-btn"
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '6px',
                      border: '1px solid var(--bs-border-color)',
                      background: 'var(--bs-success)',
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: audioLoading || !wavesurfer ? 'not-allowed' : 'pointer',
                      fontSize: '14px',
                      opacity: audioLoading || !wavesurfer ? 0.6 : 1,
                      flexShrink: 0,
                      transition: 'all 0.2s'
                    }}
                  >
                    {audioLoading ? (
                      <div className="spinner-border spinner-border-sm" role="status" style={{ width: '16px', height: '16px' }}>
                        <span className="visually-hidden">Loading...</span>
                      </div>
                    ) : isPlaying ? (
                      '⏸'
                    ) : (
                      '▶'
                    )}
                  </button>

                  {/* Waveform Container */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      ref={waveformRef}
                      style={{
                        width: '100%',
                        opacity: audioLoading ? 0.5 : 1
                      }}
                    />
                  </div>

                  {/* Time Display */}
                  <div
                    ref={timeDisplayRef}
                    style={{
                      color: 'var(--bs-body-color)',
                      fontSize: '12px',
                      fontWeight: '500',
                      minWidth: '80px',
                      textAlign: 'right',
                      opacity: 0.7
                    }}
                  >
                    0:00 / 0:00
                  </div>
                </div>
              </div>
            )}
          </div>
        </Modal.Header>
        <Modal.Body style={{ maxHeight: '70vh', overflowY: 'auto', padding: '15px' }}>
          {modalContent.isChat ? (
            <div className="chat-container">
              {parseTranscription(modalContent.content).map((message, index) => (
                <div
                  key={index}
                  className={`d-flex mb-2 ${message.speaker === 'operator' ? 'justify-content-end' : 'justify-content-start'}`}
                >
                  <div
                    className={`alert ${message.speaker === 'operator' ? 'alert-success' : 'alert-info'} chat-bubble`}
                    style={{
                      maxWidth: '75%',
                      marginBottom: 0,
                      textAlign: 'left'
                    }}
                  >
                    <strong>
                      {message.speaker === 'operator' ? 'Оператор' : 'Клиент'}
                      {message.timestamp && ` ${message.timestamp}`}:
                    </strong>
                    <div style={{ marginTop: '4px' }}>{message.text}</div>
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
        <Modal.Footer>
          <Button variant="secondary" onClick={handleModalClose}>
            Close
          </Button>
        </Modal.Footer>
      </Modal>

      {/* CSS for clickable rows and chat styling */}
      <style>{`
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
