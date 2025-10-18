import { useState, useEffect, useRef, useCallback, useMemo, memo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Grid, _ } from 'gridjs-react';
import { h } from 'gridjs';
import { Card, CardBody, CardHeader, CardTitle, Badge, Button, Modal } from 'react-bootstrap';
import { getCalls, getColumns, exportCalls, getOperators } from '@/services/api';
import { useTranslation } from 'react-i18next';
import FilterDropdown from './FilterDropdown';
import PageHeader from '@/components/layout/PageHeader';
import filterIcon from '@/assets/images/filter-icon.png';
import WaveSurfer from 'wavesurfer.js';

const CallsTable = ({ onViewChange, currentView, viewOptions }) => {
  const { t, i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();

  const [columns, setColumns] = useState([]);
  const [operators, setOperators] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const [filterButtonRef, setFilterButtonRef] = useState(null);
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

      console.log('📊 Fetching calls with params:', params);
      const data = await getCalls(params);
      setCalls(data.data);
      setTotalCalls(data.total);
    } catch (error) {
      console.error('Error fetching calls:', error);
    } finally {
      setLoadingCalls(false);
    }
  };

  // Fetch calls when URL params or columns change
  useEffect(() => {
    if (columns.length > 0) {
      fetchCalls();
    }
  }, [searchParams, columns]);

  // Handle search from PageHeader
  const handleSearch = useCallback((query) => {
    updateURLParams({ search: query, page: 1 });
  }, [updateURLParams]);

  // Handle time filter change
  const handleTimeFilterChange = useCallback((filterKey) => {
    updateURLParams({ time_filter: filterKey, page: 1 });
  }, [updateURLParams]);

  // Handle operator change
  const handleOperatorChange = useCallback((operatorId) => {
    updateURLParams({ operator_id: operatorId, page: 1 });
  }, [updateURLParams]);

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

        const row = [
          call.id,
          call.phone_number || 'N/A',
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

  // Handle filter apply
  const handleApplyFilter = (filters) => {
    setActiveFilters(filters);

    const updates = {};

    // Update time_filter URL param if dateMode is provided
    if (filters.dateMode) {
      if (filters.dateMode === 'custom' && filters.dateRange) {
        // For custom date range, use start_date and end_date params
        updates.time_filter = 'custom';
        updates.start_date = Math.floor(filters.dateRange.start.getTime() / 1000);
        updates.end_date = Math.floor(filters.dateRange.end.getTime() / 1000);
        updates.page = 1;
      } else {
        // For quick filters (today, yesterday, etc.), just use time_filter
        updates.time_filter = filters.dateMode;
        updates.page = 1;
      }
    }

    // Update columns visibility to URL if provided
    if (filters.columnVisibility) {
      // Get list of hidden columns
      const hiddenList = Object.entries(filters.columnVisibility)
        .filter(([_, isVisible]) => isVisible === false)
        .map(([colName, _]) => colName);

      // If there are hidden columns, add to URL, otherwise remove param
      updates.hidden_columns = hiddenList.length > 0 ? hiddenList.join(',') : null;
    }

    updateURLParams(updates);
  };

  // Handle reset filters
  const handleResetFilters = useCallback(() => {
    // Clear all filters and reset to defaults
    setActiveFilters(null);

    // Reset URL to just view=calls
    setSearchParams({ view: 'calls' });
  }, [setSearchParams]);

  // Handle row click to show transcription chat
  const handleRowClick = useCallback((call) => {
    setModalContent({
      title: `${t('calls.transcription')} - ${call.phone_number || 'N/A'}`,
      content: call.transcription || 'No transcription',
      isChat: true,
      callId: call.id  // Store call ID for audio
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

  // Parse transcription into chat messages
  const parseTranscription = useCallback((transcription) => {
    if (!transcription) return [];

    const lines = transcription.split('\n');
    const messages = [];
    let currentSpeaker = null;
    let currentText = [];

    lines.forEach(line => {
      const trimmedLine = line.trim();
      if (!trimmedLine) return;

      // Check for speaker prefix
      if (trimmedLine.startsWith('Оператор:') || trimmedLine.startsWith('Operator:')) {
        // Save previous message
        if (currentSpeaker && currentText.length > 0) {
          messages.push({
            speaker: currentSpeaker,
            text: currentText.join(' ')
          });
        }
        currentSpeaker = 'operator';
        currentText = [trimmedLine.replace(/^(Оператор:|Operator:)\s*/, '')];
      } else if (trimmedLine.startsWith('Клиент:') || trimmedLine.startsWith('Client:')) {
        // Save previous message
        if (currentSpeaker && currentText.length > 0) {
          messages.push({
            speaker: currentSpeaker,
            text: currentText.join(' ')
          });
        }
        currentSpeaker = 'client';
        currentText = [trimmedLine.replace(/^(Клиент:|Client:)\s*/, '')];
      } else {
        // Continue current message
        currentText.push(trimmedLine);
      }
    });

    // Save last message
    if (currentSpeaker && currentText.length > 0) {
      messages.push({
        speaker: currentSpeaker,
        text: currentText.join(' ')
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
    if (!showContentModal || !modalContent.callId || !waveformRef.current) {
      return;
    }

    let ws = null;
    let rafId = null;

    const initWavesurfer = async () => {
      setAudioLoading(true);

      try {
        // Create wavesurfer instance
        ws = WaveSurfer.create({
          container: waveformRef.current,
          waveColor: '#ffffff',
          progressColor: '#4a90e2',
          cursorColor: '#4a90e2',
          barWidth: 2,
          barRadius: 3,
          cursorWidth: 2,
          height: 60,
          barGap: 2,
          responsive: false,
          backend: 'MediaElement',  // Use HTML5 audio for better format support (8kHz, MPEG v2.5)
          mediaControls: false
        });

        // Load audio from backend proxy
        const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5007/api';
        const audioUrl = `${API_BASE_URL.replace('/api', '')}/api/calls/${modalContent.callId}/audio`;
        await ws.load(audioUrl);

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
        console.error('Error loading audio:', error);
        setAudioLoading(false);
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
      setWavesurfer(null);
      setIsPlaying(false);
      currentTimeRef.current = 0;
      setDuration(0);
    };
  }, [showContentModal, modalContent.callId]);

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
      { name: t('calls.createdAt'), width: '160px' },
    ];

    // Add dynamic columns (only visible columns) with truncation
    columns.forEach(column => {
      const isVisible = activeFilters?.columnVisibility?.[column.column_name] !== false;
      if (isVisible) {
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
      timeZone: 'Asia/Tashkent'
    });

    const row = [
      call.id,
      call.phone_number || 'N/A',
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
    return calls.map(formatCallData);
  }, [calls, formatCallData]);

  // Memoize grid columns to prevent re-renders
  const gridColumns = useMemo(() => getGridColumns(), [getGridColumns]);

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
    <Card>
      <CardHeader>
        <div>
          <CardTitle as="h5">{t('calls.title')}</CardTitle>
          <p className="text-muted mb-0">
            {t('calls.total')}: {totalCalls} {t('calls.calls')} | {columns.length} {t('columns.activeColumns')}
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
        </div>
      </CardHeader>
      <CardBody ref={cardBodyRef}>
        {/* Page Header with Search, Filter, Time Filter, and Export - Always visible */}
        <PageHeader
          onSearch={handleSearch}
          onFilterClick={(event) => {
            setFilterButtonRef(event.currentTarget);
            setShowFilterDropdown(true);
          }}
          onTimeFilterChange={handleTimeFilterChange}
          onExport={handleExport}
          searchPlaceholder={t('common.search')}
          showFilter={true}
          showTimeFilter={true}
          showExport={true}
          showOperatorFilter={false}
          showManagerFilter={false}
          showViewSwitcher={false}
          initialTimeFilter={timeFilter}
        />

        {columns.length > 0 ? (
          <>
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
          </>
        ) : (
          <div className="text-center py-4">
            <p className="text-muted">{t('calls.noData')}</p>
          </div>
        )}
      </CardBody>

      {/* Filter Dropdown */}
      <FilterDropdown
        show={showFilterDropdown}
        onClose={() => setShowFilterDropdown(false)}
        anchorEl={filterButtonRef}
        columns={columns}
        onApplyFilter={handleApplyFilter}
        currentTimeFilter={timeFilter}
        initialColumnVisibility={activeFilters?.columnVisibility}
        currentDateRange={timeFilter === 'custom' ? {
          start: new Date(parseInt(searchParams.get('start_date')) * 1000),
          end: new Date(parseInt(searchParams.get('end_date')) * 1000)
        } : getDateRangeFromFilter(timeFilter)}
      />

      {/* Transcription Chat Modal */}
      <Modal show={showContentModal} onHide={handleModalClose} size="lg" centered>
        <Modal.Header closeButton style={{ borderBottom: 'none', paddingBottom: '10px' }}>
          <div style={{ width: '100%' }}>
            <Modal.Title>{modalContent.title}</Modal.Title>

            {/* Audio Player */}
            {modalContent.callId && (
              <div className="audio-player-container" style={{ marginTop: '15px' }}>
                <div className="audio-controls" style={{
                  background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                  borderRadius: '12px',
                  padding: '15px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    {/* Play/Pause Button */}
                    <button
                      onClick={handlePlayPause}
                      disabled={audioLoading || !wavesurfer}
                      style={{
                        width: '50px',
                        height: '50px',
                        borderRadius: '50%',
                        border: 'none',
                        background: '#ffffff',
                        color: '#667eea',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: audioLoading || !wavesurfer ? 'not-allowed' : 'pointer',
                        fontSize: '20px',
                        opacity: audioLoading || !wavesurfer ? 0.6 : 1,
                        flexShrink: 0
                      }}
                    >
                      {audioLoading ? (
                        <div className="spinner-border spinner-border-sm text-primary" role="status">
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
                  </div>

                  {/* Time Display */}
                  <div
                    ref={timeDisplayRef}
                    style={{
                      color: '#ffffff',
                      fontSize: '13px',
                      fontWeight: '500',
                      paddingLeft: '5px'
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
                    <strong>{message.speaker === 'operator' ? 'Оператор' : 'Клиент'}:</strong>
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
          height: 48px !important;
        }
        .gridjs-table tbody tr:hover {
          background-color: rgba(0, 123, 255, 0.05);
        }
        .gridjs-table td {
          padding: 6px 8px !important;
          text-align: left !important;
          vertical-align: middle !important;
          height: 48px !important;
          max-height: 48px !important;
        }
        .gridjs-table th {
          padding: 8px 8px !important;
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
      `}</style>
    </Card>
  );
};

export default CallsTable;
