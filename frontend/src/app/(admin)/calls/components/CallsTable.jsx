import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Grid } from 'gridjs-react';
import { h, html } from 'gridjs';
import { Card, CardBody, CardHeader, Badge, Button, Modal, Row, Col, Tooltip as BSTooltip, OverlayTrigger } from 'react-bootstrap';
import { getCalls, getColumns, exportCalls, getOperators } from '@/services/api';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import WaveSurfer from 'wavesurfer.js';
import { Tooltip } from 'bootstrap';
import ColumnsDropdown from './ColumnsDropdown';
import SourceFilterDropdown from './SourceFilterDropdown';
import { formatNumber, formatNumberAbbreviated } from '@/utils/numberFormat';
import { getColumnTitle } from '@/utils/columnTranslation';

// Custom CSS for pagination buttons - green color
const paginationStyles = `
  .gridjs-pagination .gridjs-pages button.gridjs-currentPage {
    background-color: #10b981 !important;
    color: white !important;
    border-color: #10b981 !important;
  }
  .gridjs-pagination .gridjs-pages button:hover {
    color: #10b981 !important;
  }
`;

// Source type icon SVG strings
const SOURCE_TYPE_ICONS = {
  call: `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18" fill="none">
    <path d="M4.375 0C4.875 0 6.875 4.5 6.875 5C6.875 6 5.375 7 4.875 8C4.375 9 5.375 10 6.375 11C6.765 11.39 8.375 13 9.375 12.5C10.375 12 11.375 10.5 12.375 10.5C12.875 10.5 17.375 12.5 17.375 13C17.375 15 15.875 16.5 14.375 17C12.875 17.5 11.875 17.5 9.875 17C7.875 16.5 6.375 16 3.875 13.5C1.375 11 0.875 9.5 0.375 7.5C-0.125 5.5 -0.125 4.5 0.375 3C0.875 1.5 2.375 0 4.375 0Z" fill="#00AA56"/>
  </svg>`,
  telegram: `<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 19 19" fill="none">
    <g clipPath="url(#clip0_294_521)">
      <path d="M9.45567 0C6.9438 0.0117222 4.53881 1.01778 2.76679 2.79811C0.994775 4.57844 -2.73513e-05 6.98811 5.64011e-10 9.5C5.64016e-10 12.0196 1.00089 14.4359 2.78249 16.2175C4.56408 17.9991 6.98044 19 9.5 19C12.0196 19 14.4359 17.9991 16.2175 16.2175C17.9991 14.4359 19 12.0196 19 9.5C19 6.98044 17.9991 4.56408 16.2175 2.78249C14.4359 1.00089 12.0196 0 9.5 0L9.45567 0ZM13.3839 5.719C13.4631 5.71742 13.638 5.73721 13.752 5.82983C13.8282 5.89532 13.8766 5.98729 13.8874 6.08713C13.9001 6.16075 13.9159 6.32938 13.9033 6.46079C13.7608 7.96338 13.1417 11.6082 12.8266 13.2905C12.6936 14.003 12.4315 14.2413 12.1774 14.2642C11.6264 14.3157 11.2076 13.9001 10.6733 13.5502C9.83725 13.0015 9.36462 12.6603 8.55317 12.1252C7.61504 11.5077 8.22304 11.1673 8.75742 10.6131C8.89754 10.4674 11.328 8.25629 11.3755 8.056C11.381 8.03067 11.3865 7.93725 11.3311 7.88817C11.2757 7.83908 11.1934 7.85571 11.134 7.86917C11.0501 7.88869 9.71454 8.7714 7.12738 10.5173C6.74738 10.7785 6.40379 10.9052 6.09663 10.8973C5.75779 10.891 5.10546 10.7065 4.62017 10.549C4.02483 10.355 3.55221 10.2529 3.59338 9.92433C3.61449 9.75333 3.85014 9.57838 4.30033 9.39946C7.06958 8.19296 8.91628 7.3976 9.84042 7.01338C12.4783 5.91613 13.0269 5.72533 13.3839 5.719Z" fill="#279FDB"/>
    </g>
    <defs>
      <clipPath id="clip0_294_521">
        <rect width="19" height="19" fill="white"/>
      </clipPath>
    </defs>
  </svg>`,
  instagram: `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 22 22" fill="none">
    <path d="M14.6819 1.8335H7.28442C5.83898 1.83519 4.45324 2.41021 3.43124 3.43238C2.40925 4.45455 1.83446 5.84039 1.83301 7.28583L1.83301 14.6833C1.83471 16.1288 2.40972 17.5145 3.43189 18.5365C4.45406 19.5585 5.8399 20.1333 7.28534 20.1347H14.6828C16.1283 20.133 17.514 19.558 18.536 18.5359C19.558 17.5137 20.1328 16.1279 20.1343 14.6824V7.28491C20.1326 5.83947 19.5575 4.45373 18.5354 3.43173C17.5132 2.40973 16.1274 1.83495 14.6819 1.8335ZM18.2936 14.6824C18.2936 15.1567 18.2002 15.6264 18.0187 16.0645C17.8372 16.5027 17.5711 16.9009 17.2358 17.2362C16.9004 17.5716 16.5022 17.8377 16.064 18.0192C15.6259 18.2007 15.1562 18.2941 14.6819 18.2941H7.28442C6.32671 18.2938 5.4083 17.9132 4.73118 17.2359C4.05406 16.5586 3.67367 15.6401 3.67367 14.6824V7.28491C3.67392 6.3272 4.05454 5.40879 4.73183 4.73167C5.40912 4.05455 6.32763 3.67416 7.28534 3.67416H14.6828C15.6406 3.67441 16.559 4.05503 17.2361 4.73232C17.9132 5.40961 18.2936 6.32811 18.2936 7.28583V14.6824Z" fill="url(#paint0_linear_377_336)"/>
    <path d="M10.9828 6.25098C9.72829 6.25292 8.52571 6.7522 7.63872 7.63937C6.75172 8.52653 6.25267 9.7292 6.25098 10.9837C6.25243 12.2386 6.7515 13.4416 7.63872 14.329C8.52594 15.2164 9.72889 15.7157 10.9837 15.7174C12.2387 15.7159 13.4419 15.2167 14.3293 14.3293C15.2167 13.4419 15.7159 12.2387 15.7174 10.9837C15.7155 9.72889 15.2159 8.52604 14.3284 7.63899C13.4408 6.75194 12.2377 6.25311 10.9828 6.25189V6.25098ZM10.9828 13.8767C10.2158 13.8767 9.48017 13.572 8.9378 13.0297C8.39543 12.4873 8.09073 11.7517 8.09073 10.9846C8.09073 10.2176 8.39543 9.482 8.9378 8.93963C9.48017 8.39726 10.2158 8.09256 10.9828 8.09256C11.7498 8.09256 12.4855 8.39726 13.0278 8.93963C13.5702 9.482 13.8749 10.2176 13.8749 10.9846C13.8749 11.7517 13.5702 12.4873 13.0278 13.0297C12.4855 13.572 11.7498 13.8767 10.9828 13.8767Z" fill="url(#paint1_linear_377_336)"/>
    <path d="M15.7257 7.42067C16.352 7.42067 16.8596 6.91299 16.8596 6.28675C16.8596 5.6605 16.352 5.15283 15.7257 5.15283C15.0995 5.15283 14.5918 5.6605 14.5918 6.28675C14.5918 6.91299 15.0995 7.42067 15.7257 7.42067Z" fill="url(#paint2_linear_377_336)"/>
    <defs>
      <linearGradient id="paint0_linear_377_336" x1="10.9836" y1="1.8335" x2="10.9836" y2="20.1347" gradientUnits="userSpaceOnUse">
        <stop stopColor="#9600FF"/>
        <stop offset="0.5" stopColor="#FB016B"/>
        <stop offset="1" stopColor="#F7C600"/>
      </linearGradient>
      <linearGradient id="paint1_linear_377_336" x1="10.9842" y1="6.25098" x2="10.9842" y2="15.7174" gradientUnits="userSpaceOnUse">
        <stop stopColor="#9600FF"/>
        <stop offset="0.5" stopColor="#FB016B"/>
        <stop offset="1" stopColor="#F7C600"/>
      </linearGradient>
      <linearGradient id="paint2_linear_377_336" x1="15.7257" y1="5.15283" x2="15.7257" y2="7.42067" gradientUnits="userSpaceOnUse">
        <stop stopColor="#9600FF"/>
        <stop offset="0.5" stopColor="#FB016B"/>
        <stop offset="1" stopColor="#F7C600"/>
      </linearGradient>
    </defs>
  </svg>`
};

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
  const [selectedColumnMentions, setSelectedColumnMentions] = useState(null); // {columnName, mentionIndexes, currentIndex}
  const [currentPlayingMessageIndex, setCurrentPlayingMessageIndex] = useState(null);
  const [highlightedMessageIndex, setHighlightedMessageIndex] = useState(null); // Clicked from column list
  const gridRef = useRef(null);
  const cardBodyRef = useRef(null);
  const waveformRef = useRef(null);
  const timeDisplayRef = useRef(null);
  const currentTimeRef = useRef(0);
  const transcriptionMessagesRef = useRef({});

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

  // Handle row click to show transcription chat
  const handleRowClick = useCallback((call) => {
    // Format contact based on source type
    const contactDisplay = call.source_type === 'instagram'
      ? (call.phone_number ? `@${call.phone_number}` : 'N/A')
      : (call.phone_number || 'N/A');

    setModalContent({
      title: `${t('calls.transcription')} - ${contactDisplay}`,
      contact: contactDisplay,  // Store contact separately for Recording title
      content: call.transcription || t('calls.noTranscription'),
      isChat: true,
      callId: call.id,  // Store call ID for audio
      sourceType: call.source_type  // Store source type to check if audio exists
    });
    setShowContentModal(true);
  }, [t]);

  useEffect(() => {
    fetchColumns();
    fetchOperators();
    setLoading(false);
  }, []);

  // Handle transcription button clicks
  useEffect(() => {
    const handleDownloadClick = async (event) => {
      const callId = event.detail.id;
      const call = calls.find(c => c.id === callId);

      if (!call) {
        alert('Call not found');
        return;
      }

      if (!call.audio_url) {
        alert('No audio available for this call');
        return;
      }

      try {
        // Get auth token
        const authDataStr = localStorage.getItem('_DARKONE_AUTH_KEY_');
        if (!authDataStr) {
          alert('Please login first');
          return;
        }
        const authData = JSON.parse(authDataStr);

        // Use backend API endpoint to download audio
        const API_BASE_URL = import.meta.env.VITE_API_URL ||
          (window.location.hostname === 'localhost' ? 'http://localhost:8000/api' : 'https://api.xanavi-ai.uz/api');
        const audioUrl = `${API_BASE_URL}/calls/${call.id}/audio`;

        // Fetch audio file from backend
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
        const contactDisplay = call.contact_name || call.phone_number || call.id;
        link.download = `recording_${contactDisplay}.mp3`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(blobUrl);
      } catch (error) {
        console.error('Download error:', error);
        alert('Failed to download audio');
      }
    };

    const handleReadClick = (event) => {
      const callId = event.detail.id;
      const call = calls.find(c => c.id === callId);

      if (!call) {
        alert('Call not found');
        return;
      }

      // Use the same function as clicking on a row
      handleRowClick(call);
    };

    window.addEventListener('downloadTranscription', handleDownloadClick);
    window.addEventListener('readTranscription', handleReadClick);

    return () => {
      window.removeEventListener('downloadTranscription', handleDownloadClick);
      window.removeEventListener('readTranscription', handleReadClick);
    };
  }, [calls, handleRowClick]);

  // Initialize activeFilters from URL when columns are loaded
  useEffect(() => {
    if (columns.length > 0) {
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

      // Apply URL params for hidden columns
      if (hiddenColumns) {
        const hiddenList = hiddenColumns.split(',').filter(Boolean);
        hiddenList.forEach(colName => {
          columnVisibility[colName] = false;
        });
      }

      // Parse column filters from URL
      const columnFiltersParam = searchParams.get('column_filters');
      let columnFilters = {};
      if (columnFiltersParam) {
        try {
          columnFilters = JSON.parse(columnFiltersParam);
        } catch (e) {
          console.error('Error parsing column filters:', e);
        }
      }

      const newFilters = { columnVisibility, columnFilters };
      setActiveFilters(newFilters);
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

      // Add sort parameters
      const sortBy = searchParams.get('sort_by');
      const sortOrder = searchParams.get('sort_order');
      if (sortBy) {
        params.sort_by = sortBy;
        params.sort_order = sortOrder || 'desc';
      }

      console.log('📊 Fetching calls with params:', params);
      const data = await getCalls(params);
      console.log('✅ Calls response:', data);
      console.log('   data.data:', data.data);
      console.log('   data.total:', data.total);

      // Set calls data (quality scores are now in dynamic_columns)
      setCalls(data.data || []);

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
          headers.push(getColumnTitle(col, t));
        }
      });
      headers.push('Tokens');
      headers.push('Transcription');

      const excelData = [headers];

      data.data.forEach(call => {
        const dateObj = new Date(call.created_at);

        // Get dynamic locale based on i18n language
        const lang = i18n.language || 'en';

        let formattedDate;
        if (lang.startsWith('uz')) {
          // Custom format for Uzbek (browser uz-UZ support is poor)
          const months = ['yan', 'fev', 'mar', 'apr', 'may', 'iyun', 'iyul', 'avg', 'sen', 'okt', 'noy', 'dek'];
          const day = dateObj.getDate();
          const month = months[dateObj.getMonth()];
          const year = dateObj.getFullYear();
          const hours = String(dateObj.getHours()).padStart(2, '0');
          const minutes = String(dateObj.getMinutes()).padStart(2, '0');
          formattedDate = `${day} ${month}. ${year}, ${hours}:${minutes}`;
        } else {
          // Use native locale for en/ru
          const localeMap = {
            'en': 'en-US',
            'ru': 'ru-RU'
          };
          const locale = localeMap[lang.split('-')[0]] || 'en-US';

          formattedDate = dateObj.toLocaleString(locale, {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'Asia/Tashkent'
          });
        }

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

    // Save source types to URL if present (from source_type filter in Columns dropdown)
    if (filters.sourceTypes) {
      const selectedSources = Object.entries(filters.sourceTypes)
        .filter(([_, selected]) => selected)
        .map(([type, _]) => type)
        .join(',');
      if (selectedSources) {
        params.set('source_types', selectedSources);
      } else {
        params.delete('source_types');
      }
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

  const getSpeakerRole = (speaker) => {
    const operatorNames = ['Operator', 'Оператор', 'Менеджер', 'Manager', 'Бот', 'Bot'];
    const clientNames = ['Client', 'Клиент'];

    if (operatorNames.includes(speaker)) {
        return 'operator';
    }
    if (clientNames.includes(speaker)) {
        return 'client';
    }
    return 'operator'; // Default to operator
  };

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
        const messages = jsonData.map(item => ({
          speaker: getSpeakerRole(item.speaker),
          text: item.text || '',
          timestamp: item.time ? `(${item.time})` : null
        }));

        // Extract mentions and clean text
        return messages.map(msg => {
          const mentions = extractMentions(msg.text);
          const cleanText = removeMentionTags(msg.text);
          return {
            ...msg,
            text: cleanText,
            originalText: msg.text,
            mentions: mentions
          };
        });
      } catch (e) {
        console.error('Failed to parse list format:', e);
      }
    }

    // FORMAT 2: Dict format - {'Оператор': ['(00:23-00:24) text', ...], 'Клиент': [...]}
    if (trimmed.startsWith('{')) {
      try {
        const jsonData = JSON.parse(trimmed.replace(/'/g, '"'));

        // Extract all messages with their timestamps
        const operatorMessages = jsonData['Operator'] || jsonData['Оператор'] || jsonData['Менеджер'] || jsonData['Manager'] || jsonData['Бот'] || jsonData['Bot'] || [];
        const clientMessages = jsonData['Client'] || jsonData['Клиент'] || [];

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

        // Extract mentions and clean text
        return allMessages.map(msg => {
          const mentions = extractMentions(msg.text);
          const cleanText = removeMentionTags(msg.text);
          return {
            ...msg,
            text: cleanText,
            originalText: msg.text,
            mentions: mentions
          };
        });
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

      const operatorMatch = trimmedLine.match(/^(Operator|Оператор|Менеджер|Manager|Бот|Bot)\s*(\([^\)]+\))\s*:\s*(.*)$/);
      const clientMatch = trimmedLine.match(/^(Client|Клиент)\s*(\([^\)]+\))\s*:\s*(.*)$/);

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

    if (messages.length > 0) {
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
    }

    // Fallback for unknown format
    return [{ speaker: 'operator', text: transcription, timestamp: null }];
  }, [columns, t]);

  // Format time to MM:SS
  const formatTime = (seconds) => {
    if (!seconds || isNaN(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Handle column value click - scroll to transcription mention
  const handleColumnClick = useCallback((columnName) => {
    console.log('🔍 Column clicked:', columnName);
    if (!modalContent.content) {
      console.log('❌ No modal content');
      return;
    }

    // Parse transcription to find mentions
    const messages = parseTranscription(modalContent.content);
    console.log('📝 Total messages:', messages.length);

    // Find all message indexes that mention this column
    const mentionIndexes = [];
    messages.forEach((msg, index) => {
      if (msg.mentions && msg.mentions.some(m => m.columnName === columnName)) {
        console.log(`  ✅ Found mention in message ${index}:`, msg.mentions);
        mentionIndexes.push(index);
      }
    });

    console.log(`📌 Found ${mentionIndexes.length} mentions for column ${columnName}`);

    if (mentionIndexes.length === 0) {
      console.log('❌ No mentions found for column:', columnName);
      return;
    }

    // If clicking same column, cycle to next mention
    let nextIndex = 0;
    if (selectedColumnMentions && selectedColumnMentions.columnName === columnName) {
      nextIndex = (selectedColumnMentions.currentIndex + 1) % mentionIndexes.length;
      console.log(`🔄 Cycling to next mention: ${nextIndex} of ${mentionIndexes.length}`);
    }

    setSelectedColumnMentions({
      columnName,
      mentionIndexes,
      currentIndex: nextIndex
    });

    // Scroll to the message
    const messageIndex = mentionIndexes[nextIndex];
    console.log(`📍 Scrolling to message index: ${messageIndex}`);
    const messageElement = transcriptionMessagesRef.current[messageIndex];
    console.log(`📍 Message element:`, messageElement);
    if (messageElement) {
      // Set highlight
      setHighlightedMessageIndex(messageIndex);

      // Scroll to message
      messageElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
      console.log('✅ Scrolled to message');

      // Remove highlight after 3 seconds
      setTimeout(() => {
        setHighlightedMessageIndex(null);
      }, 3000);
    } else {
      console.log('❌ Message element not found in refs');
    }
  }, [modalContent.content, selectedColumnMentions]);

  // Update current playing message based on audio time
  const updateCurrentPlayingMessage = useCallback((currentTime) => {
    if (!modalContent.content) return;

    const messages = parseTranscription(modalContent.content);

    // Find current message based on timestamp
    let foundIndex = null;
    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i];
      if (msg.timestamp) {
        const seconds = parseTimestampToSeconds(msg.timestamp);
        if (seconds !== null && seconds <= currentTime) {
          foundIndex = i;
        } else if (seconds !== null && seconds > currentTime) {
          break;
        }
      }
    }

    if (foundIndex !== null && foundIndex !== currentPlayingMessageIndex) {
      setCurrentPlayingMessageIndex(foundIndex);
    }
  }, [modalContent.content, currentPlayingMessageIndex]);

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

            // Update current playing message highlight
            updateCurrentPlayingMessage(currentTimeRef.current);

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
      setSelectedColumnMentions(null);
      setCurrentPlayingMessageIndex(null);
      setHighlightedMessageIndex(null);
      transcriptionMessagesRef.current = {};
    };
  }, [showContentModal, modalContent.callId, modalContent.sourceType]);

  // Handle play/pause
  const handlePlayPause = useCallback(() => {
    if (wavesurfer) {
      wavesurfer.playPause();
    }
  }, [wavesurfer]);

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

  // Handle spacebar for play/pause
  useEffect(() => {
    if (!showContentModal) return;

    const handleKeyPress = (e) => {
      // Only handle spacebar if not typing in an input/textarea
      if (e.code === 'Space' && !['INPUT', 'TEXTAREA'].includes(e.target.tagName)) {
        e.preventDefault();
        handlePlayPause();
      }
    };

    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [showContentModal, handlePlayPause]);

  // Build column definitions for Grid.js
  const getGridColumns = useCallback(() => {
    const gridColumns = [
      { name: t('calls.id'), width: '60px' },
      {
        name: t('calls.phone'),
        width: '130px',
        formatter: (cell) => {
          if (!cell) return '-';
          // Parse phone and direction from the cell value
          // Format: "phone ↑" or "phone ↓" or just "phone"
          const cellStr = String(cell);
          const hasUpArrow = cellStr.includes('↑');
          const hasDownArrow = cellStr.includes('↓');

          if (hasUpArrow || hasDownArrow) {
            const phone = cellStr.replace('↑', '').replace('↓', '').trim();
            const icon = hasUpArrow ? '↑' : '↓';
            return h('div', {
              style: { display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'space-between' }
            }, [
              h('span', {}, phone),
              h('span', { style: { fontSize: 'var(--font-size-base)', opacity: '0.7' } }, icon)
            ]);
          }
          return cell;
        }
      },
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
          title: getColumnTitle(column, t),
          summary: summary
        });

        gridColumns.push({
          name: getColumnTitle(column, t),
          width: '120px',
          formatter: (cell, row) => {
            // Special formatter for source_type - show icon + text based on direction
            if (column.column_name === 'source_type' && cell && cell !== '-') {
              // Parse source type and direction from cell value
              // Format: "call|incoming" or "call|outgoing" or just "telegram"/"instagram"
              let sourceType = cell;
              let direction = 'outgoing';

              if (cell.includes('|')) {
                const parts = cell.split('|');
                sourceType = parts[0];
                direction = parts[1] || 'outgoing';
              }

              // Show icon + text for 'call' source type
              if (sourceType === 'call') {
                const iconUrl = direction === 'incoming'
                  ? '/incoming-call-icon.png'
                  : '/outgoing-call-icon.png';
                const label = direction === 'incoming'
                  ? t('filters.incomingCall')
                  : t('filters.outgoingCall');

                return html(`<div style="display: flex; align-items: center; gap: 8px; height: 100%;">
                  <img src="${iconUrl}" alt="${direction}" style="width: 18px; height: 18px; flex-shrink: 0;" />
                  <span style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${label}</span>
                </div>`);
              }

              // For telegram/instagram, show old SVG icon with text
              const iconSvg = SOURCE_TYPE_ICONS[sourceType];
              if (iconSvg) {
                const capitalizedCell = sourceType.charAt(0).toUpperCase() + sourceType.slice(1);
                return html(`<div style="display: flex; align-items: center; gap: 8px; height: 100%;">
                  ${iconSvg}
                  <span style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${capitalizedCell}</span>
                </div>`);
              }
            }

            // Format number columns using accounting.js
            if (column.data_type === 'number' && cell && cell !== '-') {
              const numberFormat = column.number_format || 'plain';
              let formatted;
              if (numberFormat === 'plain' && Math.abs(parseFloat(cell)) >= 1000) {
                // Use abbreviated format for large plain numbers
                formatted = formatNumberAbbreviated(cell);
              } else {
                formatted = formatNumber(cell, numberFormat);
              }
              return h('div', {
                className: 'cell-truncate',
                title: formatted
              }, formatted);
            }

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
          style: { fontSize: 'var(--font-size-xs)', color: '#666' }
        }, text);
      }
    });

    // Add transcription at the end with action buttons
    gridColumns.push({
      name: t('calls.transcription'),
      width: '180px',
      formatter: (_, row) => {
        // SVG Icons
        const playIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 17 17" fill="none">
          <g clip-path="url(#clip0_play)">
            <mask id="mask0_play" style="mask-type:luminance" maskUnits="userSpaceOnUse" x="0" y="0" width="17" height="17">
              <path d="M8.50033 15.5832C12.4125 15.5832 15.5837 12.412 15.5837 8.49984C15.5837 4.58771 12.4125 1.4165 8.50033 1.4165C4.5882 1.4165 1.41699 4.58771 1.41699 8.49984C1.41699 12.412 4.5882 15.5832 8.50033 15.5832Z" fill="white" stroke="white" stroke-width="2" stroke-linejoin="round"/>
              <path d="M7.08398 8.50005V6.04639L9.20898 7.27322L11.334 8.50005L9.20898 9.72689L7.08398 10.9537V8.50005Z" fill="black" stroke="black" stroke-width="2" stroke-linejoin="round"/>
            </mask>
            <g mask="url(#mask0_play)">
              <path d="M0 0H17V17H0V0Z" fill="white"/>
            </g>
          </g>
          <defs>
            <clipPath id="clip0_play">
              <rect width="17" height="17" fill="white"/>
            </clipPath>
          </defs>
        </svg>`;

        const readIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 17 17" fill="none">
          <path d="M14.875 2.125H2.125C1.7453 2.125 1.38097 2.27616 1.11404 2.54354C0.847165 2.81092 0.696 3.17525 0.696 3.555V11.475C0.696 11.8547 0.847165 12.2191 1.11404 12.4865C1.38097 12.7538 1.7453 12.905 2.125 12.905H5.7L8.5 15.705L11.3 12.905H14.875C15.2547 12.905 15.619 12.7538 15.886 12.4865C16.1528 12.2191 16.304 11.8547 16.304 11.475V3.555C16.304 3.17525 16.1528 2.81092 15.886 2.54354C15.619 2.27616 15.2547 2.125 14.875 2.125Z" stroke="white" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
          <path d="M4.5 6.5H12.5" stroke="white" stroke-width="1.5" stroke-linecap="round"/>
          <path d="M4.5 9.5H10" stroke="white" stroke-width="1.5" stroke-linecap="round"/>
        </svg>`;

        return html(`
          <div style="display: flex; gap: 8px; align-items: center; justify-content: center;">
            <button
              style="
                display: flex;
                align-items: center;
                gap: 6px;
                padding: 6px 12px;
                background: #4A90E2;
                border: none;
                border-radius: 20px;
                color: white;
                font-size: 13px;
                font-weight: 500;
                cursor: pointer;
                transition: background 0.2s;
              "
              onmouseover="this.style.background='#357ABD'"
              onmouseout="this.style.background='#4A90E2'"
              onclick="event.stopPropagation(); window.dispatchEvent(new CustomEvent('downloadTranscription', { detail: { id: ${row.cells[0].data} } }))"
            >
              ${playIcon}
              <span>${t('common.download')}</span>
            </button>
            <button
              style="
                display: flex;
                align-items: center;
                gap: 6px;
                padding: 6px 12px;
                background: #50C878;
                border: none;
                border-radius: 20px;
                color: white;
                font-size: 13px;
                font-weight: 500;
                cursor: pointer;
                transition: background 0.2s;
              "
              onmouseover="this.style.background='#45B369'"
              onmouseout="this.style.background='#50C878'"
              onclick="event.stopPropagation(); window.dispatchEvent(new CustomEvent('readTranscription', { detail: { id: ${row.cells[0].data} } }))"
            >
              ${readIcon}
              <span>${t('common.read')}</span>
            </button>
          </div>
        `);
      }
    });

    return gridColumns;
  }, [columns, activeFilters, t]);

  // Format call data for Grid.js
  const formatCallData = useCallback((call) => {
    const dateObj = new Date(call.created_at);

    // Get dynamic locale based on i18n language
    const lang = i18n.language || 'en';

    let formattedDate;
    if (lang.startsWith('uz')) {
      // Custom format for Uzbek (browser uz-UZ support is poor)
      const months = ['yan', 'fev', 'mar', 'apr', 'may', 'iyun', 'iyul', 'avg', 'sen', 'okt', 'noy', 'dek'];
      const day = dateObj.getDate();
      const month = months[dateObj.getMonth()];
      const year = dateObj.getFullYear();
      const hours = String(dateObj.getHours()).padStart(2, '0');
      const minutes = String(dateObj.getMinutes()).padStart(2, '0');
      formattedDate = `${day} ${month}. ${year}, ${hours}:${minutes}`;
    } else {
      // Use native locale for en/ru
      const localeMap = {
        'en': 'en-US',
        'ru': 'ru-RU'
      };
      const locale = localeMap[lang.split('-')[0]] || 'en-US';

      formattedDate = dateObj.toLocaleString(locale, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'Asia/Tashkent'
      });
    }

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
    const qualityColumnsMaxScores = {
      'opening_score': 10,
      'discovery_score': 25,
      'presentation_score': 30,
      'objection_score': 20,
      'closing_score': 15,
      'total_score': 100,
    };

    columns.forEach(column => {
      const isVisible = activeFilters?.columnVisibility?.[column.column_name] !== false;
      if (isVisible) {
        let value = call.dynamic_columns?.[column.column_name];
        const maxScore = qualityColumnsMaxScores[column.column_name];

        // Special handling for source_type - include direction in the value
        if (column.column_name === 'source_type') {
          if (value === 'call') {
            // Add direction suffix so formatter knows which icon to show
            value = `call|${call.call_direction || 'outgoing'}`;
          }
        } else if (maxScore) {
            if (value !== null && value !== undefined && value !== '-') {
                const percentage = (parseFloat(value) / maxScore) * 100;
                value = `${percentage.toFixed(0)}% (${parseFloat(value).toFixed(0)}/${maxScore})`;
            }
        } else if (column.column_name === 'total_score') {
          const qualityColumns = ['opening_score', 'discovery_score', 'presentation_score', 'objection_score', 'closing_score'];
          let totalScore = 0;
          qualityColumns.forEach(colName => {
            const score = call.dynamic_columns?.[colName];
            if (score !== null && score !== undefined) {
              totalScore += parseFloat(score) || 0;
            }
          });
          value = totalScore;
          const maxTotalScore = 100;
          const percentage = (totalScore / maxTotalScore) * 100;
          value = `${percentage.toFixed(0)}% (${totalScore.toFixed(0)}/${maxTotalScore})`;
        }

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
  }, [columns, activeFilters, i18n.language]);

  // Format calls data for Grid.js
  const gridData = useMemo(() => {
    console.log('🔄 Computing gridData from calls:', calls);
    console.log('   columns.length:', columns.length);
    console.log('   calls.length:', calls.length);
    const result = calls.map(formatCallData);
    console.log('   gridData result:', result);
    return result;
  }, [calls, formatCallData]);

  // Helper function to map column index to column name for sorting
  const getColumnName = useCallback((columnIndex) => {
    console.log(`📍 getColumnName(${columnIndex})`);

    // Static columns mapping
    if (columnIndex === 0) return 'id';
    if (columnIndex === 1) return 'phone_number';
    if (columnIndex === 2) return 'operator_name';
    if (columnIndex === 3) return 'creation_date';

    // Calculate dynamic column count
    const visibleDynamicColumns = columns.filter(col =>
      activeFilters?.columnVisibility?.[col.column_name] !== false
    );

    console.log(`   Visible dynamic columns:`, visibleDynamicColumns.map(c => c.column_name));

    const dynamicColumnsEnd = 4 + visibleDynamicColumns.length;

    // Dynamic columns
    if (columnIndex < dynamicColumnsEnd) {
      const dynamicIndex = columnIndex - 4;
      const columnName = visibleDynamicColumns[dynamicIndex]?.column_name || 'unknown';
      console.log(`   → Dynamic column [${dynamicIndex}]: "${columnName}"`);
      return columnName;
    }

    // Token count and transcription are not sortable (or return as fallback)
    console.log(`   → Fallback: "creation_date"`);
    return 'creation_date'; // fallback
  }, [columns, activeFilters]);

  // Memoize grid columns to prevent re-renders
  const gridColumns = useMemo(() => getGridColumns(), [getGridColumns]);

  // Initialize tooltips and sorting for column headers
  useEffect(() => {
    let tooltipList = [];
    let attempts = 0;
    const maxAttempts = 5;

    const initTooltipsAndSorting = () => {
      attempts++;

      // Find all th elements in Grid.js table
      const table = cardBodyRef.current?.querySelector('table');
      if (!table) {
        if (attempts < maxAttempts) {
          setTimeout(initTooltipsAndSorting, 200);
        }
        return;
      }

      const thElements = table.querySelectorAll('thead th');
      console.log('🔍 Sorting/Tooltip Debug:', {
        totalHeaders: thElements.length,
        headerTexts: Array.from(thElements).map(th => th.textContent),
        summaries: gridColumns.columnSummaries?.length || 0,
        attempts: attempts
      });

      // Check if table is fully rendered (has data rows)
      const rows = table.querySelectorAll('tbody tr');
      if (rows.length === 0 && attempts < maxAttempts) {
        console.log('⏳ No data rows yet, retrying...');
        setTimeout(initTooltipsAndSorting, 200);
        return;
      }

      if (thElements.length === 0 && attempts < maxAttempts) {
        console.log('⏳ No headers yet, retrying...');
        setTimeout(initTooltipsAndSorting, 200);
        return;
      }

      // Add click handlers for sorting to ALL column headers
      thElements.forEach((th, index) => {
        // Make all headers clickable and sortable
        th.style.cursor = 'pointer';
        th.style.userSelect = 'none';

        // Get current sort state
        const currentSortBy = searchParams.get('sort_by');
        const currentSortOrder = searchParams.get('sort_order') || 'desc';
        const columnName = getColumnName(index);

        // Add sort indicator
        if (currentSortBy === columnName) {
          const indicator = currentSortOrder === 'asc' ? ' ↑' : ' ↓';
          if (!th.textContent.includes('↑') && !th.textContent.includes('↓')) {
            th.textContent = th.textContent + indicator;
          }
        }

        // Remove old click handler if exists
        const oldHandler = th._sortClickHandler;
        if (oldHandler) {
          th.removeEventListener('click', oldHandler);
        }

        // Add new click handler with 3 states: desc → asc → none
        const clickHandler = (e) => {
          console.log(`🖱️ CLICK detected on column ${index}`, e.target);
          const columnName = getColumnName(index);
          console.log(`🔄 Sorting column ${index}: "${columnName}"`);

          // Get fresh sort state from URL
          const currentParams = new URLSearchParams(window.location.search);
          const currentSortBy = currentParams.get('sort_by');
          const currentSortOrder = currentParams.get('sort_order') || 'desc';

          // Update URL parameters
          const params = new URLSearchParams(window.location.search);
          params.set('page', '1'); // Reset to first page

          if (currentSortBy === columnName) {
            // Clicking same column: cycle through desc → asc → none
            if (currentSortOrder === 'desc') {
              // desc → asc
              console.log(`  ↑ Switching to ASC`);
              params.set('sort_by', columnName);
              params.set('sort_order', 'asc');
            } else {
              // asc → none (remove sorting)
              console.log(`  ✕ Removing sort`);
              params.delete('sort_by');
              params.delete('sort_order');
            }
          } else {
            // Clicking different column: start with desc
            console.log(`  ↓ Starting with DESC`);
            params.set('sort_by', columnName);
            params.set('sort_order', 'desc');
          }

          // Trigger data reload
          setSearchParams(params);
        };

        th._sortClickHandler = clickHandler;
        th.addEventListener('click', clickHandler);
      });

      // Initialize tooltips for dynamic columns (with summaries)
      if (gridColumns.columnSummaries) {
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

              const tooltip = new Tooltip(thElement, {
                trigger: 'hover focus',
                delay: { show: 200, hide: 100 }
              });
              tooltipList.push(tooltip);
            }
          }
        });

        console.log('✅ Initialized', tooltipList.length, 'tooltips');
      }

      console.log('✅ Attached sort handlers to', thElements.length, 'column headers');
    };

    // Start initialization after a short delay
    const timer = setTimeout(initTooltipsAndSorting, 300);

    return () => {
      clearTimeout(timer);
      tooltipList.forEach(tooltip => tooltip.dispose());
      // Remove click handlers on cleanup
      const table = cardBodyRef.current?.querySelector('table');
      if (table) {
        const thElements = table.querySelectorAll('thead th');
        thElements.forEach(th => {
          const handler = th._sortClickHandler;
          if (handler) {
            th.removeEventListener('click', handler);
            delete th._sortClickHandler;
          }
        });
      }
    };
  }, [gridData, gridColumns]); // Remove getColumnName, searchParams, setSearchParams to prevent too many re-renders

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
      {/* Custom CSS for pagination */}
      <style>{paginationStyles}</style>

      {/* Page Title */}
      <Row>
        <Col xs={12}>
          <div className="page-title-box">
            <div>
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
                {t('calls.allCalls')}: {t('calls.total')}: {totalCalls} {t('calls.calls')} / {operators.length} {t('dashboard.activeSpeakers')}
                {(activeFilters || timeFilter !== 'all_time' || searchQuery || operatorId) && (
                  <span
                    className="ms-2"
                    style={{
                      cursor: 'pointer',
                      backgroundColor: '#10b981',
                      color: 'white',
                      padding: '2px 8px',
                      borderRadius: '4px',
                      fontSize: '11px',
                      fontWeight: '500',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '2px'
                    }}
                    onClick={handleResetFilters}
                    title={t('calls.resetFilters') || 'Reset all filters'}
                  >
                    <i className="bx bx-filter-alt" style={{ fontSize: '14px' }}></i>
                    {t('filters.clearFilters')}
                    <i className="bx bx-x" style={{ fontSize: '14px' }}></i>
                  </span>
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
                        fontSize: 'var(--font-size-xs)',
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
        initialSourceTypes={activeFilters?.sourceTypes}
      />

      {/* Transcription Chat Modal */}
      <Modal show={showContentModal} onHide={handleModalClose} size="xl" centered contentClassName="rounded-modal">
        <Modal.Body style={{ maxHeight: '85vh', overflowY: 'hidden', padding: '20px', background: 'var(--bs-body-bg)' }}>
          {/* Audio Player - Only show for phone calls, not Instagram chats */}
          {modalContent.callId && modalContent.sourceType !== 'instagram' && (
            <div className="audio-player-container" style={{
              background: 'var(--bs-body-bg)',
              paddingBottom: '20px',
              marginBottom: '20px',
              borderBottom: '1px solid rgba(255, 255, 255, 0.1)'
            }}>
              {/* Title and Action Buttons */}
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '12px'
              }}>
                <div style={{
                  fontSize: 'var(--font-size-lg)',
                  fontWeight: 'var(--font-weight-medium)',
                  color: 'var(--bs-body-color)'
                }}>
                  {t('calls.recording')} - {modalContent.contact || 'N/A'}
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
                          const speaker = msg.speaker === 'operator' ? t('calls.operator') : t('calls.caller');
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
                        fontSize: 'var(--font-size-xs)',
                        fontWeight: 'var(--font-weight-medium)',
                        whiteSpace: 'nowrap',
                        zIndex: 1000,
                        animation: 'fadeInDown 0.2s ease-in-out',
                        border: '1px solid rgba(255, 255, 255, 0.1)'
                      }}>
                        {t('common.copied')}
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
                      fontSize: 'var(--font-size-base)',
                      fontWeight: 'var(--font-weight-medium)',
                      opacity: audioLoading || !wavesurfer ? 0.6 : 1,
                      transition: 'all 0.2s',
                      padding: '0 16px'
                    }}
                  >
                    {audioLoading ? (
                      <>
                        <div className="spinner-border spinner-border-sm" role="status" style={{ width: '14px', height: '14px' }}>
                          <span className="visually-hidden">{t('common.loading')}</span>
                        </div>
                        <span>{t('common.loading').replace('...', '')}</span>
                      </>
                    ) : isPlaying ? (
                      <>
                        <span style={{ fontSize: 'var(--font-size-lg)' }}>⏸</span>
                        <span>{t('common.pause')}</span>
                      </>
                    ) : (
                      <>
                        <span style={{ fontSize: 'var(--font-size-lg)' }}>▶</span>
                        <span>{t('common.play')}</span>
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
                  fontSize: 'var(--font-size-xs)',
                  fontWeight: 'var(--font-weight-normal)',
                  textAlign: 'right',
                  marginTop: '8px'
                }}
              >
                0:00
              </div>
            </div>
          )}

          {/* Two Column Layout: Column Values (Left) + Transcription (Right) */}
          <Row style={{ height: modalContent.callId && modalContent.sourceType !== 'instagram' ? 'calc(85vh - 220px)' : 'calc(85vh - 60px)' }}>
            {/* Left Column - Column Values */}
            <Col md={4} style={{
              overflowY: 'auto',
              paddingRight: '12px',
              borderRight: '1px solid rgba(255, 255, 255, 0.1)',
              maxHeight: '100%'
            }}>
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
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {filteredColumns.map(col => {
                      // Get the value for this column
                      let value = currentCall.dynamic_columns?.[col.column_name];

                      // Special handling for total_score - calculate from 5 quality blocks
                      if (col.column_name === 'total_score') {
                        const qualityColumns = ['opening_score', 'discovery_score', 'presentation_score', 'objection_score', 'closing_score'];
                        let totalScore = 0;
                        qualityColumns.forEach(colName => {
                          const score = currentCall.dynamic_columns?.[colName];
                          if (score !== null && score !== undefined) {
                            totalScore += parseFloat(score) || 0;
                          }
                        });
                        value = totalScore;
                      }

                      return (
                        <div
                          key={col.id}
                          onClick={() => handleColumnClick(col.column_name)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '12px',
                            padding: '12px',
                            background: 'rgba(30, 41, 59, 0.3)',
                            border: '1px solid rgba(255, 255, 255, 0.1)',
                            borderRadius: '8px',
                            cursor: 'pointer',
                            transition: 'all 0.2s'
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.background = 'rgba(30, 41, 59, 0.5)';
                            e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.2)';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.background = 'rgba(30, 41, 59, 0.3)';
                            e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.1)';
                          }}
                        >
                          {col.icon && (
                            <div style={{
                              width: '36px',
                              height: '36px',
                              borderRadius: '8px',
                              backgroundColor: col.color || '#3b82f6',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: 'white',
                              flexShrink: 0
                            }}>
                              <IconifyIcon icon={col.icon} width={20} height={20} />
                            </div>
                          )}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{
                              fontSize: 'var(--font-size-xs)',
                              color: 'rgba(255, 255, 255, 0.5)',
                              marginBottom: '2px',
                              textTransform: 'uppercase',
                              letterSpacing: '0.5px'
                            }}>
                              {getColumnTitle(col, t)}
                            </div>
                            <div style={{
                              fontSize: 'var(--font-size-md)',
                              fontWeight: 'var(--font-weight-medium)',
                              color: 'var(--bs-body-color)',
                              wordBreak: 'break-word'
                            }}>
                              {value}
                            </div>
                          </div>
                        </div>
                      );
                    })}

                  </div>
                );
              })()}
            </Col>

            {/* Right Column - Transcription */}
            <Col md={8} style={{
              overflowY: 'auto',
              paddingLeft: '12px',
              maxHeight: '100%'
            }}>
              {modalContent.isChat ? (
            <div className="transcription-container" style={{
              background: 'rgba(30, 41, 59, 0.3)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '12px',
              padding: '20px',
              paddingBottom: '30px',
              minHeight: '100px'
            }}>
              {parseTranscription(modalContent.content).map((message, index) => {
                const isPlaying = currentPlayingMessageIndex === index;
                const isHighlighted = highlightedMessageIndex === index;

                // Determine background and border based on state
                let background = 'transparent';
                let border = '1px solid transparent';

                if (isHighlighted) {
                  // Highlighted from column click (yellow/amber)
                  background = 'rgba(251, 191, 36, 0.2)';
                  border = '1px solid rgba(251, 191, 36, 0.5)';
                } else if (isPlaying) {
                  // Currently playing (blue)
                  background = 'rgba(59, 130, 246, 0.15)';
                  border = '1px solid rgba(59, 130, 246, 0.3)';
                }

                return (
                  <div
                    key={index}
                    ref={(el) => transcriptionMessagesRef.current[index] = el}
                    onClick={() => handleMessageClick(message.timestamp)}
                    style={{
                      display: 'flex',
                      gap: '12px',
                      marginBottom: '16px',
                      cursor: message.timestamp && wavesurfer ? 'pointer' : 'default',
                      padding: '8px',
                      borderRadius: '6px',
                      transition: 'all 0.3s',
                      background: background,
                      border: border
                    }}
                    onMouseEnter={(e) => {
                      if (message.timestamp && wavesurfer && !isPlaying && !isHighlighted) {
                        e.currentTarget.style.background = 'rgba(255, 255, 255, 0.05)';
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (!isPlaying && !isHighlighted) {
                        e.currentTarget.style.background = 'transparent';
                        e.currentTarget.style.borderColor = 'transparent';
                      }
                    }}
                  >
                  {/* Timestamp with icons */}
                  <div style={{
                    fontSize: 'var(--font-size-xs)',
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
                              fontSize: 'var(--font-size-xs)'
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
                      fontSize: 'var(--font-size-base)',
                      fontWeight: 'var(--font-weight-medium)',
                      color: message.speaker === 'operator' ? '#10b981' : '#3b82f6',
                      marginBottom: '4px'
                    }}>
                      {message.speaker === 'operator' ? t('calls.operator') : t('calls.caller')}
                    </div>
                    <div style={{
                      fontSize: 'var(--font-size-base)',
                      color: 'var(--bs-body-color)',
                      lineHeight: 'var(--line-height-normal)'
                    }}>
                      {renderMessageWithHighlights(message)}
                    </div>
                  </div>
                </div>
                );
              })}
{parseTranscription(modalContent.content).length === 0 && (
                        <p>{t('calls.noTranscription')}</p>
                    )}
            </div>
              ) : (
                <div style={{ whiteSpace: 'pre-wrap', wordWrap: 'break-word' }}>
                  {modalContent.content}
                </div>
              )}
            </Col>
          </Row>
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
