import { useState, useEffect, useRef, useCallback, useMemo, memo } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import { Grid } from 'gridjs-react';
import { h, html } from 'gridjs';
import { Card, CardBody, CardHeader, Badge, Button, Modal, Row, Col, Tooltip as BSTooltip, OverlayTrigger } from 'react-bootstrap';
import { getCalls, getCall, getColumns, exportCalls, getOperators, analyzeCallMessages } from '@/services/api';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import WaveSurfer from 'wavesurfer.js';
import { Tooltip } from 'bootstrap';
import ColumnsDropdown from './ColumnsDropdown';
import CallCard from './CallCard';
import { formatNumber, formatNumberAbbreviated } from '@/utils/numberFormat';
import { getColumnTitle } from '@/utils/columnTranslation';
import useGlobalTimeFilter from '@/hooks/useGlobalTimeFilter';

// Memoized Grid component to prevent re-renders when parent state changes
const MemoizedGrid = memo(({ gridKey, columns, data, gridRef }) => (
  <Grid
    key={gridKey}
    ref={gridRef}
    columns={columns}
    data={data}
    pagination={false}
    search={false}
    sort={false}
    fixedHeader={false}
    className={{ table: 'table table-hover' }}
  />
), (prevProps, nextProps) => {
  // Only re-render if these specific props change
  return prevProps.gridKey === nextProps.gridKey &&
         prevProps.columns === nextProps.columns &&
         prevProps.data === nextProps.data;
});

// Custom CSS for pagination buttons and sticky columns
const paginationStyles = `
  .custom-pagination .btn-outline-primary {
    color: #BEFF1D !important;
    border-color: #BEFF1D !important;
    background-color: transparent !important;
  }
  .custom-pagination .btn-outline-primary:hover {
    background-color: rgba(190, 255, 29, 0.1) !important;
    border-color: #BEFF1D !important;
    color: #BEFF1D !important;
  }
  .custom-pagination .btn-outline-primary:disabled {
    color: rgba(190, 255, 29, 0.3) !important;
    border-color: rgba(190, 255, 29, 0.3) !important;
  }

  /* Make transcription column (last column) sticky on the right - ONLY position, everything else same as other cells */
  .gridjs-table td:last-child {
    position: sticky !important;
    right: 0 !important;
    z-index: 10 !important;
  }

  .gridjs-table th:last-child {
    position: sticky !important;
    right: 0 !important;
    z-index: 21 !important;
  }

  /* Remove extra bottom gap from transcription header */
  .gridjs-table thead tr th:last-child {
    border-bottom: 0 !important;
    padding-bottom: 12px !important;
  }

  /* Grid.js container needs max-height and scroll for sticky to work */
  .gridjs-container {
    max-height: calc(100vh - 300px) !important;
    overflow-y: auto !important;
    overflow-x: auto !important;
  }

  /* Remove overflow from wrapper */
  .gridjs-wrapper {
    overflow: visible !important;
  }

  /* Remove all table borders */
  .gridjs-table {
    border: none !important;
    border-collapse: collapse !important;
    border-spacing: 0 !important;
  }

  .gridjs-table thead {
    border: none !important;
  }

  .gridjs-table thead tr {
    border: none !important;
  }

  .gridjs-table th {
    border: none !important;
    border-left: none !important;
    border-right: none !important;
  }

  /* Table body cells with borders and lighter design */
  .gridjs-table td {
    background: rgba(26, 31, 44, 0.6) !important;
    border: 1px solid rgba(255, 255, 255, 0.05) !important;
  }

  /* Header row - glassmorphic style with sticky, NO gaps between cells */
  .gridjs-table thead th {
    position: sticky !important;
    top: 0 !important;
    z-index: 20 !important;
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%) !important;
    backdrop-filter: blur(2.5px) !important;
    padding: 12px !important;
    border: 0 !important;
    border-width: 0 !important;
    border-style: none !important;
    outline: none !important;
    box-shadow: none !important;
    margin: 0 !important;
  }

  /* Single unified box-shadow for entire header row */
  .gridjs-table thead tr {
    box-shadow: -1px 1px 2px 0 #000 inset, 0 0 25px 0 rgba(0, 0, 0, 0.25) !important;
  }

  /* Gap below header */
  .gridjs-table thead tr th {
    border-bottom: 16px solid transparent !important;
  }

  /* First header cell - rounded left corners */
  .gridjs-table thead th:first-child {
    border-top-left-radius: 32.5px !important;
    border-bottom-left-radius: 32.5px !important;
  }

  /* Last header cell - rounded right corners */
  .gridjs-table thead th:last-child {
    border-top-right-radius: 32.5px !important;
    border-bottom-right-radius: 32.5px !important;
  }

  /* Table body rows */
  .gridjs-table tbody tr {
    background: transparent !important;
  }

  /* First row - top corners rounded */
  .gridjs-table tbody tr:first-child td:first-child {
    border-top-left-radius: 32.5px !important;
  }

  .gridjs-table tbody tr:first-child td:last-child {
    border-top-right-radius: 32.5px !important;
  }

  /* Last row - bottom corners rounded */
  .gridjs-table tbody tr:last-child td:first-child {
    border-bottom-left-radius: 32.5px !important;
  }

  .gridjs-table tbody tr:last-child td:last-child {
    border-bottom-right-radius: 32.5px !important;
  }

  /* Mobile Responsive Styles */
  @media (max-width: 576px) {
    /* Hide floating buttons on mobile - they'll interfere with cards */
    .refresh-button-glassmorphism,
    .filter-button-glassmorphism,
    .clear-filter-button-glassmorphism,
    .export-button-glassmorphism {
      display: none !important;
    }

    /* Hide Grid table on mobile */
    .gridjs-wrapper {
      display: none !important;
    }

    /* Adjust pagination for mobile */
    .custom-pagination {
      flex-direction: column !important;
      gap: 12px;
      font-size: 0.85rem;
    }

    /* Card header margin - needs to be lower than fixed header */
    .card-header {
      margin-top: 130px !important;
    }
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
    <path d="M14.6819 1.8335H7.28442C5.83898 1.83519 4.45324 2.41021 3.43124 3.43238C2.40925 4.45455 1.83446 5.84039 1.83301 7.28583L1.83301 14.6833C1.83471 16.1288 2.40972 17.5145 3.43189 18.5365C4.45406 19.5585 5.8399 20.1333 7.28534 20.1347H14.6828C16.1283 20.133 17.514 19.558 18.536 18.5359C19.558 17.5137 20.1328 16.1279 20.1343 14.6824V7.28491C20.1326 5.83947 19.5575 4.45373 18.5354 3.43173C17.5132 2.40973 16.1274 1.83495 14.6819 1.8335ZM18.2936 14.6824C18.2936 15.1567 18.2002 15.6264 18.0187 16.0645C17.8372 16.5027 17.5711 16.9009 17.2358 17.2362C16.9004 17.5716 16.5022 17.8377 16.064 18.0192C15.6259 18.2007 15.1562 18.2941 14.6819 18.2941H7.28442C6.32671 18.2938 5.4083 17.9132 4.73118 17.2359C4.05406 16.5586 3.67367 15.6401 3.67367 14.6824V7.28491C3.67392 6.3272 4.05454 5.40879 4.73183 4.73167C5.40912 4.05455 6.32763 3.67416 7.28534 3.67416H14.6828C15.6406 3.67441 16.559 4.05503 17.2361 4.73232C17.9132 5.40961 18.2936 6.32811 18.2936 7.28583V14.6824Z" fill="#ffffff" opacity="0.9"/>
    <path d="M10.9828 6.25098C9.72829 6.25292 8.52571 6.7522 7.63872 7.63937C6.75172 8.52653 6.25267 9.7292 6.25098 10.9837C6.25243 12.2386 6.7515 13.4416 7.63872 14.329C8.52594 15.2164 9.72889 15.7157 10.9837 15.7174C12.2387 15.7159 13.4419 15.2167 14.3293 14.3293C15.2167 13.4419 15.7159 12.2387 15.7174 10.9837C15.7155 9.72889 15.2159 8.52604 14.3284 7.63899C13.4408 6.75194 12.2377 6.25311 10.9828 6.25189V6.25098ZM10.9828 13.8767C10.2158 13.8767 9.48017 13.572 8.9378 13.0297C8.39543 12.4873 8.09073 11.7517 8.09073 10.9846C8.09073 10.2176 8.39543 9.482 8.9378 8.93963C9.48017 8.39726 10.2158 8.09256 10.9828 8.09256C11.7498 8.09256 12.4855 8.39726 13.0278 8.93963C13.5702 9.482 13.8749 10.2176 13.8749 10.9846C13.8749 11.7517 13.5702 12.4873 13.0278 13.0297C12.4855 13.572 11.7498 13.8767 10.9828 13.8767Z" fill="#ffffff" opacity="0.9"/>
    <path d="M15.7257 7.42067C16.352 7.42067 16.8596 6.91299 16.8596 6.28675C16.8596 5.6605 16.352 5.15283 15.7257 5.15283C15.0995 5.15283 14.5918 5.6605 14.5918 6.28675C14.5918 6.91299 15.0995 7.42067 15.7257 7.42067Z" fill="#ffffff" opacity="0.9"/>
  </svg>`
};

const CallsTable = () => {
  const { t, i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { timeFilter, dateRange, clearTimeFilter } = useGlobalTimeFilter();

  const [columns, setColumns] = useState([]);
  const [operators, setOperators] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showContentModal, setShowContentModal] = useState(false);
  const [modalContent, setModalContent] = useState({ title: '', content: '' });
  const [activeFilters, setActiveFilters] = useState(null);
  const [totalCalls, setTotalCalls] = useState(0);
  const [calls, setCalls] = useState([]);
  const [sharedCall, setSharedCall] = useState(null); // Call fetched from URL deal_id (not in calls list)
  const [loadingCalls, setLoadingCalls] = useState(false);
  const [wavesurfer, setWavesurfer] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioLoading, setAudioLoading] = useState(false);
  const [duration, setDuration] = useState(0);
  const [showColumnsDropdown, setShowColumnsDropdown] = useState(false);
  const [columnsAnchorEl, setColumnsAnchorEl] = useState(null);
  const [showCopyTooltip, setShowCopyTooltip] = useState(false);
  const [showShareTooltip, setShowShareTooltip] = useState(false);
  const [selectedColumnMentions, setSelectedColumnMentions] = useState(null); // {columnName, mentionIndexes, currentIndex}
  const [currentPlayingMessageIndex, setCurrentPlayingMessageIndex] = useState(null);
  const [highlightedMessageIndex, setHighlightedMessageIndex] = useState(null); // Clicked from column list

  // AI Chat state
  const [aiChatMessages, setAiChatMessages] = useState([]); // [{role: 'user'|'assistant', content: string}]
  const [aiChatInput, setAiChatInput] = useState('');
  const [aiChatLoading, setAiChatLoading] = useState(false);
  const aiChatContainerRef = useRef(null);

  // Message Analysis state (per-message analysis for Analyze column)
  const [messageAnalysis, setMessageAnalysis] = useState(null); // {message_analyses: [], objection_matches: []}
  const [messageAnalysisLoading, setMessageAnalysisLoading] = useState(false);
  const [expandedAnalyses, setExpandedAnalyses] = useState({}); // {messageIndex: true/false}
  const [messageHeights, setMessageHeights] = useState({}); // {index: height} for sync
  const analyzeColumnRef = useRef(null);
  const dialogColumnRef = useRef(null);

  // Mobile modal tab state: 'values' | 'analyze' | 'transcription' | 'assistant'
  const [activeModalTab, setActiveModalTab] = useState('transcription');

  // Mobile view detection
  const [isMobile, setIsMobile] = useState(typeof window !== 'undefined' ? window.innerWidth <= 768 : false);

  const gridRef = useRef(null);
  const cardBodyRef = useRef(null);
  const waveformRef = useRef(null);
  const timeDisplayRef = useRef(null);
  const currentTimeRef = useRef(0);
  const transcriptionMessagesRef = useRef({});
  const showContentModalRef = useRef(showContentModal); // Ref to track modal state for popstate
  const wavesurferRef = useRef(wavesurfer); // Ref to track wavesurfer for popstate
  const callsRef = useRef(calls); // Ref to access calls without triggering re-renders

  // Read filters from URL
  const searchQuery = searchParams.get('search') || '';
  const currentPage = parseInt(searchParams.get('page')) || 1;
  // timeFilter now comes from useGlobalTimeFilter hook above
  const operatorId = searchParams.get('operator_id') ? parseInt(searchParams.get('operator_id')) : null;
  const hiddenColumns = searchParams.get('hidden_columns') || '';
  const sourceTypesParam = searchParams.get('source_types');
  const columnFiltersParam = searchParams.get('column_filters');
  const sortBy = searchParams.get('sort_by');
  const sortOrder = searchParams.get('sort_order');
  // Backwards-compat: accept both call_id (new) and deal_id (legacy)
  const sharedCallId = (searchParams.get('call_id') || searchParams.get('deal_id'))
    ? parseInt(searchParams.get('call_id') || searchParams.get('deal_id'))
    : null;
  const askQuestion = searchParams.get('ask') || null; // Auto-send to AI chat
  const objectionCategory = searchParams.get('objection_category') || null; // Filter by objection category
  const objectionContextParam = searchParams.get('objection_context'); // Context from objections page
  const objectionContext = useMemo(() => {
    if (!objectionContextParam) return null;
    try {
      return JSON.parse(decodeURIComponent(objectionContextParam));
    } catch (e) {
      console.error('Failed to parse objection_context:', e);
      return null;
    }
  }, [objectionContextParam]);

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
      const arr = Array.isArray(columnsData) ? columnsData : [];
      setColumns(arr.filter(col => col.is_active));
    } catch (error) {
      console.error('Error fetching columns:', error);
      setColumns([]);
    }
  };

  const fetchOperators = async () => {
    try {
      const operatorsData = await getOperators();
      setOperators(Array.isArray(operatorsData) ? operatorsData : []);
    } catch (error) {
      console.error('Error fetching operators:', error);
      setOperators([]);
    }
  };

  // Handle row click to show transcription chat
  const handleRowClick = useCallback((call) => {
    const contactDisplay = call.source_type === 'instagram'
      ? (call.phone_number ? `@${call.phone_number}` : '-')
      : (call.phone_number || '-');

    setModalContent({
      title: `${t('calls.transcription')} - ${contactDisplay}`,
      contact: contactDisplay,
      content: call.transcription || t('calls.noTranscription'),
      isChat: true,
      callId: call.id,
      sourceType: call.source_type
    });
    setAiChatMessages([]);
    setAiChatInput('');
    setShowContentModal(true);

    // Update URL with call_id for sharing
    setSearchParams(prev => {
      const newParams = new URLSearchParams(prev);
      newParams.set('call_id', call.id.toString());
      newParams.delete('deal_id');  // clean up legacy param
      return newParams;
    });
  }, [t, setSearchParams]);

  // Fetch message analysis when modal opens
  const fetchMessageAnalysis = useCallback(async (callId) => {
    if (!callId) return;

    setMessageAnalysisLoading(true);
    setMessageAnalysis(null);
    setExpandedAnalyses({});

    try {
      const result = await analyzeCallMessages(callId);
      setMessageAnalysis(result);
    } catch (error) {
      console.error('Message analysis error:', error);
      setMessageAnalysis({ message_analyses: [], objection_matches: [], error: error.message });
    } finally {
      setMessageAnalysisLoading(false);
    }
  }, []);

  // Auto-fetch message analysis when modal opens
  useEffect(() => {
    if (showContentModal && modalContent.callId) {
      fetchMessageAnalysis(modalContent.callId);
    }
  }, [showContentModal, modalContent.callId, fetchMessageAnalysis]);

  // Calculate message heights for sync after Dialog renders
  useEffect(() => {
    if (showContentModal && modalContent.content) {
      const timer = setTimeout(() => {
        const heights = {};
        Object.keys(transcriptionMessagesRef.current).forEach(idx => {
          const el = transcriptionMessagesRef.current[idx];
          if (el) heights[idx] = el.offsetHeight;
        });
        if (Object.keys(heights).length > 0) {
          setMessageHeights(heights);
        }
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [showContentModal, modalContent.content]);

  // Get analysis for a specific message index
  const getAnalysisForMessage = useCallback((messageIndex) => {
    if (!messageAnalysis?.message_analyses) return null;
    return messageAnalysis.message_analyses.find(a => a.message_index === messageIndex);
  }, [messageAnalysis]);

  // Get objection match for a specific message index
  const getObjectionMatchForMessage = useCallback((messageIndex) => {
    if (!messageAnalysis?.objection_matches) return null;
    return messageAnalysis.objection_matches.find(m => m.message_index === messageIndex);
  }, [messageAnalysis]);

  // Toggle expanded state for analysis
  const toggleAnalysisExpanded = useCallback((messageIndex) => {
    setExpandedAnalyses(prev => ({
      ...prev,
      [messageIndex]: !prev[messageIndex]
    }));
  }, []);

  // Sync scroll between analyze and dialog columns
  const handleAnalyzeScroll = useCallback((e) => {
    if (dialogColumnRef.current) {
      dialogColumnRef.current.scrollTop = e.target.scrollTop;
    }
  }, []);

  const handleDialogScroll = useCallback((e) => {
    if (analyzeColumnRef.current) {
      analyzeColumnRef.current.scrollTop = e.target.scrollTop;
    }
  }, []);

  // Copy share link to clipboard
  const copyShareLink = useCallback(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('call_id', modalContent.callId);
    url.searchParams.delete('deal_id');
    navigator.clipboard.writeText(url.toString());
    setShowShareTooltip(true);
    setTimeout(() => setShowShareTooltip(false), 2000);
  }, [modalContent.callId]);

  // Send message to AI chat (optionally with a pre-set message for auto-send)
  const sendAiChatMessage = useCallback(async (autoMessage = null) => {
    const messageToSend = autoMessage || aiChatInput.trim();
    if (!messageToSend || aiChatLoading || !modalContent.callId) return;

    const userMessage = messageToSend;
    if (!autoMessage) setAiChatInput('');
    setAiChatLoading(true);

    // Add user message to chat
    const newMessages = [...aiChatMessages, { role: 'user', content: userMessage }];
    setAiChatMessages(newMessages);

    try {
      const authDataStr = localStorage.getItem('_DARKONE_AUTH_KEY_');
      const authData = authDataStr ? JSON.parse(authDataStr) : null;

      if (!authData?.token) {
        throw new Error('Authentication required');
      }

      const API_BASE_URL = import.meta.env.VITE_API_URL ||
        (window.location.hostname === 'localhost' ? 'http://localhost:8000/api' : 'https://api.xanavi-ai.uz/api');

      const response = await fetch(`${API_BASE_URL}/calls/${modalContent.callId}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${authData.token}`
        },
        body: JSON.stringify({
          message: userMessage,
          history: aiChatMessages,
          objection_context: objectionContext
        })
      });

      if (!response.ok) {
        throw new Error('Failed to get AI response');
      }

      const data = await response.json();

      // Add AI response to chat
      setAiChatMessages(prev => [...prev, { role: 'assistant', content: data.response }]);

    } catch (error) {
      console.error('AI Chat error:', error);
      setAiChatMessages(prev => [...prev, {
        role: 'assistant',
        content: `Error: ${error.message}. Please try again.`
      }]);
    } finally {
      setAiChatLoading(false);
    }
  }, [aiChatInput, aiChatLoading, modalContent.callId, aiChatMessages, objectionContext]);

  // Scroll AI chat to bottom when new messages arrive
  useEffect(() => {
    if (aiChatContainerRef.current) {
      aiChatContainerRef.current.scrollTop = aiChatContainerRef.current.scrollHeight;
    }
  }, [aiChatMessages]);

  // Auto-send question to AI chat when modal opens with ?ask= parameter (from objections page)
  const askQuestionProcessed = useRef(false);
  const lastAskQuestion = useRef(null);

  // Reset askQuestionProcessed when askQuestion changes (new navigation from objections)
  useEffect(() => {
    if (askQuestion !== lastAskQuestion.current) {
      askQuestionProcessed.current = false;
      lastAskQuestion.current = askQuestion;
    }
  }, [askQuestion]);

  useEffect(() => {
    // Only process once per askQuestion
    if (askQuestionProcessed.current) return;
    if (!showContentModal || !modalContent.callId || !askQuestion) return;
    if (aiChatLoading) return;

    askQuestionProcessed.current = true;

    // Small delay to ensure modal is fully rendered
    const timer = setTimeout(() => {
      sendAiChatMessage(askQuestion);
    }, 800);
    return () => clearTimeout(timer);
  }, [showContentModal, modalContent.callId, askQuestion, aiChatLoading, sendAiChatMessage]);

  useEffect(() => {
    fetchColumns();
    fetchOperators();
    setLoading(false);
  }, []);

  // Handle window resize for mobile view
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth <= 768);
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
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
  const fetchCalls = useCallback(async () => {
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
        if (timeFilter === 'custom' && dateRange) {
          // For custom date range, use dateRange from hook (already in Unix timestamp format)
          params.start_date = dateRange.startDate;
          params.end_date = dateRange.endDate;
        } else {
          // For quick filters, calculate date range
          const calculatedRange = getDateRangeFromFilter(timeFilter);
          if (calculatedRange) {
            params.start_date = Math.floor(calculatedRange.start.getTime() / 1000);
            params.end_date = Math.floor(calculatedRange.end.getTime() / 1000);
          }
        }
      }

      // Add source type filter
      if (sourceTypesParam) {
        params.source_types = sourceTypesParam;
      }

      // Add column filters
      if (columnFiltersParam) {
        try {
          params.column_filters = columnFiltersParam; // Send as JSON string
        } catch (e) {
          console.error('Error parsing column filters:', e);
        }
      }

      // Add sort parameters
      if (sortBy) {
        params.sort_by = sortBy;
        params.sort_order = sortOrder || 'desc';
      }

      // Add objection category filter (from dashboard drill-down)
      if (objectionCategory) {
        params.objection_category = objectionCategory;
      }

      console.log('📊 Fetching calls with params:', params);
      console.log('   columnFiltersParam:', columnFiltersParam);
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
  }, [currentPage, searchQuery, operatorId, timeFilter, dateRange, sourceTypesParam, columnFiltersParam, sortBy, sortOrder, objectionCategory]);

  // Fetch calls when filters change
  useEffect(() => {
    fetchCalls();
  }, [fetchCalls]);

  // Helper function to close modal and cleanup
  const closeModalAndCleanup = useCallback(() => {
    // Cleanup wavesurfer if playing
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
      setDuration(0);
    }
    setShowContentModal(false);
    setModalContent({ title: '', content: '', callId: null });
    setSharedCall(null); // Clear shared call when modal closes
  }, [wavesurfer]);

  // Keep refs in sync with state
  useEffect(() => {
    showContentModalRef.current = showContentModal;
  }, [showContentModal]);

  useEffect(() => {
    wavesurferRef.current = wavesurfer;
  }, [wavesurfer]);

  useEffect(() => {
    callsRef.current = calls;
  }, [calls]);

  // Handle browser back/forward navigation directly via popstate
  useEffect(() => {
    const handlePopState = () => {
      // Check URL directly when browser navigation happens
      const urlParams = new URLSearchParams(window.location.search);
      const callIdFromUrl = urlParams.get('call_id') || urlParams.get('deal_id');

      // If no call_id in URL but modal is open, close it
      // Use refs to get latest state values and avoid stale closures
      if (!callIdFromUrl && showContentModalRef.current) {
        const ws = wavesurferRef.current;
        if (ws) {
          try {
            if (ws.isPlaying()) {
              ws.pause();
            }
            ws.destroy();
          } catch (error) {
            console.error('Error cleaning up wavesurfer:', error);
          }
          setWavesurfer(null);
          setIsPlaying(false);
          setDuration(0);
        }
        setShowContentModal(false);
        setModalContent({ title: '', content: '', callId: null });
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []); // No dependencies - refs handle the latest values

  // Open modal from URL on initial page load (for shared links)
  // This runs when sharedCallId changes (navigation from objections page)
  const initialUrlProcessed = useRef(false);
  const lastSharedCallId = useRef(null);

  // Reset initialUrlProcessed when sharedCallId changes (new navigation)
  useEffect(() => {
    if (sharedCallId !== lastSharedCallId.current) {
      initialUrlProcessed.current = false;
      lastSharedCallId.current = sharedCallId;
    }
  }, [sharedCallId]);

  useEffect(() => {
    // Only process URL once per sharedCallId
    if (initialUrlProcessed.current) return;
    if (!sharedCallId) return;

    initialUrlProcessed.current = true;

    const openSharedCall = async () => {
      // First check if call is in current loaded calls
      let call = callsRef.current.find(c => c.id === sharedCallId);

      // If not found in current list, fetch from API
      if (!call) {
        try {
          call = await getCall(sharedCallId);
          setSharedCall(call);
        } catch (error) {
          console.error('Error fetching shared call:', error);
          return;
        }
      }

      if (call) {
        const contactDisplay = call.source_type === 'instagram'
          ? (call.phone_number ? `@${call.phone_number}` : '-')
          : (call.phone_number || '-');

        setModalContent({
          title: `${t('calls.transcription')} - ${contactDisplay}`,
          contact: contactDisplay,
          content: call.transcription || t('calls.noTranscription'),
          isChat: true,
          callId: call.id,
          sourceType: call.source_type
        });
        setAiChatMessages([]);
        setAiChatInput('');
        setShowContentModal(true);
      }
    };

    openSharedCall();
  }, [sharedCallId, t]);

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
          headers.push(getColumnTitle(col, t, i18n.language));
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
          ? (call.phone_number ? `@${call.phone_number}` : '-')
          : (call.phone_number || '-');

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

    // Clear global time filter from localStorage FIRST
    localStorage.removeItem('xanavi_global_time_filter');
    localStorage.removeItem('xanavi_global_date_range');

    // Clear all URL parameters
    setSearchParams({});
  }, [setSearchParams]);

  // Toggle columns dropdown
  const toggleColumnsDropdown = (event) => {
    setColumnsAnchorEl(event.currentTarget);
    setShowColumnsDropdown(!showColumnsDropdown);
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
    const mentions = Array.isArray(message.mentions) ? message.mentions : [];
    if (mentions.length === 0) {
      return message.text;
    }

    const parts = [];
    let lastIndex = 0;

    // Sort mentions by start index
    const sortedMentions = [...mentions].sort((a, b) => a.startIndex - b.startIndex);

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
            borderRadius: '3px',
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

  // Handle timestamp click in AI response - scroll to message AND seek audio
  const handleAiTimestampClick = useCallback((timestamp) => {
    // Find message with this timestamp
    const messages = parseTranscription(modalContent.content);
    const messageIndex = messages.findIndex(msg => {
      if (!msg.timestamp) return false;
      const msgTime = msg.timestamp.replace(/[()]/g, '').split('-')[0].trim();
      return msgTime === timestamp || msg.timestamp.includes(timestamp);
    });

    if (messageIndex >= 0) {
      // On mobile, switch to transcription tab first
      if (isMobile) {
        setActiveModalTab('transcription');
        // Wait for tab switch and DOM update, then scroll
        setTimeout(() => {
          setHighlightedMessageIndex(messageIndex);
          const messageElement = transcriptionMessagesRef.current[messageIndex];
          if (messageElement) {
            messageElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }, 100);
      } else {
        setHighlightedMessageIndex(messageIndex);
        // Scroll to message
        const messageElement = transcriptionMessagesRef.current[messageIndex];
        if (messageElement) {
          messageElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
      // Clear highlight after 3 seconds
      setTimeout(() => setHighlightedMessageIndex(null), 3000);
    }

    // Also seek audio to this timestamp
    if (wavesurfer) {
      const seconds = parseTimestampToSeconds(timestamp);
      if (seconds !== null) {
        const duration = wavesurfer.getDuration();
        if (duration > 0) {
          wavesurfer.seekTo(seconds / duration);
          // Auto-play after seeking
          if (!isPlaying) {
            wavesurfer.play();
          }
        }
      }
    }
  }, [modalContent.content, wavesurfer, isPlaying, parseTimestampToSeconds, parseTranscription, isMobile]);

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
      // IMPORTANT: Destroy any existing wavesurfer before creating new one
      // Use ref to get latest instance (avoids stale closure issues)
      const existingWs = wavesurferRef.current;
      if (existingWs) {
        try {
          if (existingWs.isPlaying()) {
            existingWs.pause();
          }
          existingWs.destroy();
          setWavesurfer(null);
          wavesurferRef.current = null;
        } catch (error) {
          console.error('Error destroying previous wavesurfer:', error);
        }
      }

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
      setDuration(0);
    }

    // Close modal and cleanup state
    setShowContentModal(false);
    setModalContent({ title: '', content: '', callId: null });
    setSharedCall(null);
    setAiChatMessages([]);
    setAiChatInput('');

    // Remove call_id (and legacy deal_id), ask and objection_context from URL
    const newParams = new URLSearchParams(searchParams);
    newParams.delete('call_id');
    newParams.delete('deal_id');
    newParams.delete('ask');
    newParams.delete('objection_context');
    setSearchParams(newParams, { replace: true });
  }, [wavesurfer, searchParams, setSearchParams]);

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
      { name: t('calls.id'), width: '45px' },
      {
        name: t('calls.phone'),
        width: '98px',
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
              style: { display: 'flex', alignItems: 'center', gap: '4px', justifyContent: 'space-between' }
            }, [
              h('span', {}, phone),
              h('span', { style: { fontSize: 'var(--font-size-base)', opacity: '0.7' } }, icon)
            ]);
          }
          return cell;
        }
      },
      { name: t('calls.operator'), width: '112px' },
      { name: t('calls.createdAt'), width: '120px' },
    ];

    // Add dynamic columns (only visible columns) with truncation
    // Also store column summaries for tooltip initialization
    const columnSummaries = [];

    // Note: response_time is now a dynamic column from API, not static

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
          title: getColumnTitle(column, t, currentLang),
          summary: summary
        });

        gridColumns.push({
          name: getColumnTitle(column, t, currentLang),
          width: '90px',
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

              // For telegram/instagram, show SVG icon with text + direction
              const iconSvg = SOURCE_TYPE_ICONS[sourceType];
              if (iconSvg) {
                const capitalizedCell = sourceType.charAt(0).toUpperCase() + sourceType.slice(1);

                // Add direction label for instagram
                let label = capitalizedCell;
                if (sourceType === 'instagram' && direction) {
                  // Use localized labels
                  const directionLabel = direction === 'incoming'
                    ? t('filters.incoming')
                    : t('filters.outgoing');
                  label = `${capitalizedCell} - ${directionLabel}`;
                }

                return html(`<div style="display: flex; align-items: center; gap: 8px; height: 100%;">
                  ${iconSvg}
                  <span style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${label}</span>
                </div>`);
              }
            }

            // Format number columns using accounting.js
            if (column.data_type === 'number' && cell && cell !== '-') {
              // Quality columns - show as percentage
              const qualityColumnsMaxScores = {
                'opening_score': 10,
                'discovery_score': 25,
                'presentation_score': 30,
                'objection_score': 20,
                'closing_score': 15,
              };

              const maxScore = qualityColumnsMaxScores[column.column_name];

              if (maxScore) {
                // Quality column - convert score to percentage (score/maxScore*100)
                const score = parseFloat(cell);
                if (isNaN(score)) return h('div', { className: 'cell-truncate' }, '-');
                const percentage = (score / maxScore) * 100;
                const formatted = `${percentage.toFixed(0)}%`;
                return h('div', {
                  className: 'cell-truncate',
                  title: formatted
                }, formatted);
              } else if (column.column_name === 'total_score') {
                // Total score - convert score to percentage (score/100*100 = score itself)
                const score = parseFloat(cell);
                if (isNaN(score)) return h('div', { className: 'cell-truncate' }, '-');
                const percentage = score; // total_score max is 100, so score itself is percentage
                const formatted = `${percentage.toFixed(0)}%`;
                return h('div', {
                  className: 'cell-truncate',
                  title: formatted
                }, formatted);
              }

              // Other number columns - regular formatting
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
      width: '90px',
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
      width: '135px',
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
          <path d="M14.875 2.125H2.125C1.7453 2.125 1.38097 2.27616 1.11404 2.54354C0.847165 2.81092 0.696 3.17525 0.696 3.555V11.475C0.696 11.8547 0.847165 12.2191 1.11404 12.4865C1.38097 12.7538 1.7453 12.905 2.125 12.905H5.7L8.5 15.705L11.3 12.905H14.875C15.2547 12.905 15.619 12.7538 15.886 12.4865C16.1528 12.2191 16.304 11.8547 16.304 11.475V3.555C16.304 3.17525 16.1528 2.81092 15.886 2.54354C15.619 2.27616 15.2547 2.125 14.875 2.125Z" stroke="#000" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
          <path d="M4.5 6.5H12.5" stroke="#000" stroke-width="1.5" stroke-linecap="round"/>
          <path d="M4.5 9.5H10" stroke="#000" stroke-width="1.5" stroke-linecap="round"/>
        </svg>`;

        return html(`
          <div style="display: flex; gap: 8px; align-items: center; justify-content: center;">
            <button
              style="
                display: flex;
                align-items: center;
                gap: 6px;
                padding: 6px 12px;
                background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
                border: 1px solid rgba(255, 255, 255, 0.08);
                border-radius: 20px;
                color: rgba(255, 255, 255, 0.8);
                font-size: var(--font-size-sm);
                font-weight: 500;
                cursor: pointer;
                transition: all 0.2s;
                backdrop-filter: blur(7.5px);
                -webkit-backdrop-filter: blur(7.5px);
                box-shadow: -1px 1px 2px 0 #283044 inset, 0 4px 40px 0 rgba(0, 0, 0, 0.25);
              "
              onmouseover="this.style.background='rgba(26, 31, 44, 0.8)'; this.style.borderColor='rgba(255, 255, 255, 0.15)'"
              onmouseout="this.style.background='linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)'; this.style.borderColor='rgba(255, 255, 255, 0.08)'"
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
                background: #BEFF1D;
                border: none;
                border-radius: 20px;
                color: #000;
                font-size: var(--font-size-sm);
                font-weight: 700;
                cursor: pointer;
                transition: all 0.2s;
              "
              onmouseover="this.style.background='#A3DD19'"
              onmouseout="this.style.background='#BEFF1D'"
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

    let formattedDate, fullFormattedDate;
    if (lang.startsWith('uz')) {
      // Custom format for Uzbek (browser uz-UZ support is poor)
      const months = ['yan', 'fev', 'mar', 'apr', 'may', 'iyun', 'iyul', 'avg', 'sen', 'okt', 'noy', 'dek'];
      const day = dateObj.getDate();
      const month = months[dateObj.getMonth()];
      const year = dateObj.getFullYear();
      const hours = String(dateObj.getHours()).padStart(2, '0');
      const minutes = String(dateObj.getMinutes()).padStart(2, '0');
      fullFormattedDate = `${day} ${month}. ${year}, ${hours}:${minutes}`;
      formattedDate = `${day} ${month}. ${hours}:${minutes}`; // Without year
    } else {
      // Use native locale for en/ru
      const localeMap = {
        'en': 'en-US',
        'ru': 'ru-RU'
      };
      const locale = localeMap[lang.split('-')[0]] || 'en-US';

      fullFormattedDate = dateObj.toLocaleString(locale, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'Asia/Tashkent'
      });

      // Short format without year
      formattedDate = dateObj.toLocaleString(locale, {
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
      ? (call.phone_number ? `@${call.phone_number}` : '-')
      : (call.phone_number || '-');

    // Create date cell with tooltip
    const dateCell = h('span', {
      'data-bs-toggle': 'tooltip',
      'data-bs-placement': 'top',
      'data-bs-title': fullFormattedDate,
      className: 'date-cell-tooltip',
      style: 'cursor: help; border-bottom: 1px dotted rgba(255,255,255,0.3);'
    }, formattedDate);

    const row = [
      call.id,
      contactDisplay,
      call.operator_name || '-',
      dateCell,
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

        // Special handling for response_time - get from call object, not dynamic_columns
        if (column.column_name === 'response_time') {
          value = call.response_time ? `${call.response_time}s` : '-';
        }
        // Special handling for source_type - include direction in the value
        else if (column.column_name === 'source_type') {
          if (value === 'call') {
            // Add direction suffix so formatter knows which icon to show
            value = `call|${call.call_direction || 'outgoing'}`;
          }
        } else if (maxScore && column.column_name !== 'total_score') {
            // Don't format here - let Grid formatter handle it
            // Just pass raw score value
            value = value !== null && value !== undefined && value !== '-' ? value : '-';
        } else if (column.column_name === 'total_score') {
          const qualityColumns = ['opening_score', 'discovery_score', 'presentation_score', 'objection_score', 'closing_score'];
          let totalScore = 0;
          qualityColumns.forEach(colName => {
            const score = call.dynamic_columns?.[colName];
            if (score !== null && score !== undefined) {
              totalScore += parseFloat(score) || 0; // scores are raw scores (0-10, 0-25, etc)
            }
          });
          // Return raw total score - Grid formatter will handle percentage
          value = totalScore;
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

    // Static columns mapping (response_time is now dynamic from API)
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

    // Dynamic columns (start from index 4)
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
  // Use refs to store mutable values that don't trigger re-renders
  const tooltipListRef = useRef([]);
  const observerRef = useRef(null);
  const initTimeoutRef = useRef(null);

  // Function to initialize sorting icons and handlers
  const initSortingAndTooltips = useCallback(() => {
    // Find all th elements in Grid.js table
    const table = cardBodyRef.current?.querySelector('table');
    if (!table) return false;

    const thElements = table.querySelectorAll('thead th');
    if (thElements.length === 0) return false;

    // Check if table has data rows
    const rows = table.querySelectorAll('tbody tr');
    if (rows.length === 0) return false;

    // Check if sorting is already initialized (has sort icons)
    const existingSortIcons = table.querySelectorAll('thead th .sort-icon');
    if (existingSortIcons.length === thElements.length) {
      // Already initialized, just update sort state colors
      const currentSortBy = new URLSearchParams(window.location.search).get('sort_by');
      const currentSortOrder = new URLSearchParams(window.location.search).get('sort_order') || 'desc';

      thElements.forEach((th, index) => {
        const sortSvg = th.querySelector('.sort-icon');
        if (sortSvg) {
          const columnName = getColumnName(index);
          const pathUp = sortSvg.querySelector('path:first-child');
          const pathDown = sortSvg.querySelector('path:last-child');

          if (currentSortBy === columnName) {
            if (currentSortOrder === 'asc') {
              pathUp?.setAttribute('fill', '#BEFF1D');
              pathDown?.setAttribute('fill', 'rgba(255, 255, 255, 0.3)');
            } else {
              pathUp?.setAttribute('fill', 'rgba(255, 255, 255, 0.3)');
              pathDown?.setAttribute('fill', '#BEFF1D');
            }
          } else {
            pathUp?.setAttribute('fill', 'rgba(255, 255, 255, 0.3)');
            pathDown?.setAttribute('fill', 'rgba(255, 255, 255, 0.3)');
          }
        }
      });
      return true;
    }

    console.log('🔧 Initializing sorting icons...');

    // Clear old tooltips
    tooltipListRef.current.forEach(tooltip => {
      try { tooltip.dispose(); } catch (e) {}
    });
    tooltipListRef.current = [];

    // Add click handlers for sorting to ALL column headers
    thElements.forEach((th, index) => {
      // Make all headers clickable and sortable
      th.style.cursor = 'pointer';
      th.style.userSelect = 'none';

      // Get current sort state
      const currentSortBy = new URLSearchParams(window.location.search).get('sort_by');
      const currentSortOrder = new URLSearchParams(window.location.search).get('sort_order') || 'desc';
      const columnName = getColumnName(index);

      // Remove old sort SVG if exists
      const oldSvg = th.querySelector('.sort-icon');
      if (oldSvg) oldSvg.remove();

      // Create sort icon SVG
      const sortSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      sortSvg.setAttribute('class', 'sort-icon');
      sortSvg.setAttribute('width', '9');
      sortSvg.setAttribute('height', '15');
      sortSvg.setAttribute('viewBox', '0 0 9 15');
      sortSvg.setAttribute('fill', 'none');
      sortSvg.style.marginLeft = '0px';
      sortSvg.style.display = 'inline-block';
      sortSvg.style.verticalAlign = 'middle';
      sortSvg.style.flexShrink = '0';

      // Create paths for up and down arrows
      const pathDown = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      pathDown.setAttribute('d', 'M0.756964 8.70573H8.24304C8.91615 8.70573 9.25271 9.68161 8.77776 10.2506L5.03472 14.7344C4.73905 15.0885 4.26095 15.0885 3.96843 14.7344L0.222245 10.2506C-0.252712 9.68161 0.0838466 8.70573 0.756964 8.70573Z');

      const pathUp = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      pathUp.setAttribute('d', 'M8.77776 4.74943L5.03472 0.265637C4.73905 -0.0885456 4.26095 -0.0885456 3.96843 0.265637L0.222245 4.74943C-0.252712 5.31839 0.0838466 6.29427 0.756964 6.29427H8.24304C8.91615 6.29427 9.25271 5.31839 8.77776 4.74943Z');

      // Set colors based on sort state
      if (currentSortBy === columnName) {
        if (currentSortOrder === 'asc') {
          pathUp.setAttribute('fill', '#BEFF1D');
          pathDown.setAttribute('fill', 'rgba(255, 255, 255, 0.3)');
        } else {
          pathUp.setAttribute('fill', 'rgba(255, 255, 255, 0.3)');
          pathDown.setAttribute('fill', '#BEFF1D');
        }
      } else {
        pathUp.setAttribute('fill', 'rgba(255, 255, 255, 0.3)');
        pathDown.setAttribute('fill', 'rgba(255, 255, 255, 0.3)');
      }

      sortSvg.appendChild(pathUp);
      sortSvg.appendChild(pathDown);
      th.appendChild(sortSvg);

      // Remove old click handler if exists
      const oldHandler = th._sortClickHandler;
      if (oldHandler) {
        th.removeEventListener('click', oldHandler);
      }

      // Add new click handler with 3 states: desc → asc → none
      const clickHandler = (e) => {
        console.log(`🖱️ CLICK detected on column ${index}`, e.target);
        const colName = getColumnName(index);
        console.log(`🔄 Sorting column ${index}: "${colName}"`);

        // Get fresh sort state from URL
        const currentParams = new URLSearchParams(window.location.search);
        const sortBy = currentParams.get('sort_by');
        const sortOrder = currentParams.get('sort_order') || 'desc';

        // Update URL parameters
        const params = new URLSearchParams(window.location.search);
        params.set('page', '1'); // Reset to first page

        if (sortBy === colName) {
          // Clicking same column: cycle through desc → asc → none
          if (sortOrder === 'desc') {
            // desc → asc
            console.log(`  ↑ Switching to ASC`);
            params.set('sort_by', colName);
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
          params.set('sort_by', colName);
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
      // Start from index 4 (skip ID, Phone, Operator, Date - Response Time is first in columnSummaries)
      const startIndex = 4;

      gridColumns.columnSummaries.forEach((colInfo, index) => {
        const thElement = thElements[startIndex + index];
        if (thElement && colInfo.summary) {
          thElement.setAttribute('data-bs-toggle', 'tooltip');
          thElement.setAttribute('data-bs-placement', 'top');
          thElement.setAttribute('title', colInfo.summary);
          thElement.style.borderBottom = '1px dotted #999';

          const tooltip = new Tooltip(thElement, {
            trigger: 'hover focus',
            delay: { show: 200, hide: 100 }
          });
          tooltipListRef.current.push(tooltip);
        }
      });
    }

    // Initialize tooltips for date cells
    const dateCells = table.querySelectorAll('.date-cell-tooltip');
    dateCells.forEach(cell => {
      const tooltip = new Tooltip(cell, {
        trigger: 'hover focus',
        delay: { show: 200, hide: 100 }
      });
      tooltipListRef.current.push(tooltip);
    });

    console.log('✅ Sorting initialized with', thElements.length, 'columns');
    return true;
  }, [getColumnName, setSearchParams, gridColumns.columnSummaries]);

  // Effect to set up MutationObserver for detecting Grid.js table changes
  useEffect(() => {
    const cardBody = cardBodyRef.current;
    if (!cardBody) return;

    // Initial setup with retry
    let attempts = 0;
    const maxAttempts = 10;

    const tryInit = () => {
      attempts++;
      if (initSortingAndTooltips()) {
        return;
      }
      if (attempts < maxAttempts) {
        initTimeoutRef.current = setTimeout(tryInit, 200);
      }
    };

    initTimeoutRef.current = setTimeout(tryInit, 100);

    // Set up MutationObserver to detect when Grid.js recreates the table
    observerRef.current = new MutationObserver((mutations) => {
      // Check if any mutation affected the table structure
      const tableAffected = mutations.some(mutation => {
        // Check if table was added/removed
        if (mutation.type === 'childList') {
          const hasTableChange = Array.from(mutation.addedNodes).some(node =>
            node.nodeType === 1 && (node.tagName === 'TABLE' || node.querySelector?.('table'))
          ) || Array.from(mutation.removedNodes).some(node =>
            node.nodeType === 1 && (node.tagName === 'TABLE' || node.querySelector?.('table'))
          );
          if (hasTableChange) return true;
        }
        // Check if thead was modified
        if (mutation.target.tagName === 'THEAD' || mutation.target.closest?.('thead')) {
          return true;
        }
        return false;
      });

      if (tableAffected) {
        // Debounce re-initialization
        if (initTimeoutRef.current) {
          clearTimeout(initTimeoutRef.current);
        }
        initTimeoutRef.current = setTimeout(() => {
          console.log('🔄 Table structure changed, re-initializing sorting...');
          initSortingAndTooltips();
        }, 100);
      }
    });

    observerRef.current.observe(cardBody, {
      childList: true,
      subtree: true,
      attributes: false
    });

    return () => {
      if (initTimeoutRef.current) {
        clearTimeout(initTimeoutRef.current);
      }
      if (observerRef.current) {
        observerRef.current.disconnect();
      }
      tooltipListRef.current.forEach(tooltip => {
        try { tooltip.dispose(); } catch (e) {}
      });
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
  }, [initSortingAndTooltips]);

  // Re-initialize sorting when gridData changes (new data loaded)
  useEffect(() => {
    if (gridData.length > 0) {
      // Small delay to let Grid.js render
      const timer = setTimeout(() => {
        initSortingAndTooltips();
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [gridData, initSortingAndTooltips]);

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

      {/* Refresh Button - Floating (hidden on mobile) */}
      <button
        className="refresh-button-glassmorphism"
        onClick={() => fetchCalls()}
        title={t("common.refresh") || "Refresh"}
        style={{
          position: "fixed",
          top: "64px",
          left: "128px",
          zIndex: 1051,
          display: isMobile ? 'none' : 'flex',
          width: "49px",
          height: "49px",
          borderRadius: "50%",
          background:
            "linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)",
          border: "1px solid rgba(255, 255, 255, 0.08)",
          color: "rgba(255, 255, 255, 0.8)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
          backdropFilter: "blur(7.5px)",
          WebkitBackdropFilter: "blur(7.5px)",
          boxShadow:
            "-1px 1px 2px 0 #283044 inset, 0 4px 40px 0 rgba(0, 0, 0, 0.25)",
        }}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="25"
          height="26"
          viewBox="0 0 25 26"
          fill="none"
        >
          <path
            d="M23.4466 16.45C21.9815 21.1155 17.623 24.5 12.4733 24.5C7.3236 24.5 2.9651 21.1155 1.5 16.45V23.35M23.4466 2.65V9.55C21.9815 4.88445 17.623 1.5 12.4733 1.5C7.3236 1.5 2.9651 4.88445 1.5 9.55"
            stroke="white"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {/* Filter Button - Floating (hidden on mobile) */}
      <button
        ref={columnsAnchorEl}
        className="filter-button-glassmorphism"
        onClick={toggleColumnsDropdown}
        title={t("common.filter") || "Filter"}
        style={{
          position: "fixed",
          top: "64px",
          left: "188px",
          zIndex: 1051,
          display: isMobile ? 'none' : 'flex',
          height: "49px",
          minWidth: "120px",
          padding: "0 24px",
          borderRadius: "38px",
          background:
            "linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)",
          border: "1px solid rgba(255, 255, 255, 0.08)",
          color: "#787B84",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: "9px",
          cursor: "pointer",
          backdropFilter: "blur(7.5px)",
          WebkitBackdropFilter: "blur(7.5px)",
          boxShadow:
            "-1px 1px 2px 0 #283044 inset, 0 4px 40px 0 rgba(0, 0, 0, 0.25)",
          fontSize: "var(--font-size-lg)",
          fontWeight: "600",
        }}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="31"
          height="16"
          viewBox="0 0 31 16"
          fill="none"
        >
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M0 1.37778C0 1.01237 0.181448 0.661925 0.504427 0.403542C0.827406 0.145159 1.26546 0 1.72222 0H29.2778C29.7345 0 30.1726 0.145159 30.4956 0.403542C30.8186 0.661925 31 1.01237 31 1.37778C31 1.74319 30.8186 2.09363 30.4956 2.35201C30.1726 2.6104 29.7345 2.75556 29.2778 2.75556H1.72222C1.26546 2.75556 0.827406 2.6104 0.504427 2.35201C0.181448 2.09363 0 1.74319 0 1.37778ZM3.44444 7.57778C3.44444 7.21237 3.62589 6.86193 3.94887 6.60354C4.27185 6.34516 4.7099 6.2 5.16667 6.2H25.8333C26.2901 6.2 26.7281 6.34516 27.0511 6.60354C27.3741 6.86193 27.5556 7.21237 27.5556 7.57778C27.5556 7.94319 27.3741 8.29363 27.0511 8.55201C26.7281 8.8104 26.2901 8.95556 25.8333 8.95556H5.16667C4.7099 8.95556 4.27185 8.8104 3.94887 8.55201C3.62589 8.29363 3.44444 7.94319 3.44444 7.57778ZM8.61111 13.7778C8.61111 13.4124 8.79256 13.0619 9.11554 12.8035C9.43852 12.5452 9.87657 12.4 10.3333 12.4H20.6667C21.1234 12.4 21.5615 12.5452 21.8845 12.8035C22.2074 13.0619 22.3889 13.4124 22.3889 13.7778C22.3889 14.1432 22.2074 14.4936 21.8845 14.752C21.5615 15.0104 21.1234 15.1556 20.6667 15.1556H10.3333C9.87657 15.1556 9.43852 15.0104 9.11554 14.752C8.79256 14.4936 8.61111 14.1432 8.61111 13.7778Z"
            fill="#787B84"
          />
        </svg>
        <span>{t("common.filter") || "ФИЛЬТР"}</span>
        <svg width="12" height="8" viewBox="0 0 12 8" fill="none">
          <path
            d="M1 1.5L6 6.5L11 1.5"
            stroke="#787B84"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {/* Clear Filter Button - Floating (show if filters active) */}
      {(() => {
        const params = Array.from(searchParams.keys());
        return (
          params.length > 0 &&
          !(
            params.length === 1 &&
            params[0] === "page" &&
            searchParams.get("page") === "1"
          )
        );
      })() && (
        <button
          className="clear-filter-button-glassmorphism"
          onClick={handleResetFilters}
          title={t("filters.clearFilters") || "Clear filters"}
          style={{
            position: "fixed",
            top: "64px",
            right: "150px",
            zIndex: 1051,
            display: isMobile ? 'none' : 'flex',
            width: "49px",
            height: "49px",
            borderRadius: "50%",
            background:
              "linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)",
            border: "1px solid rgba(255, 255, 255, 0.08)",
            color: "rgba(255, 255, 255, 0.8)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            backdropFilter: "blur(7.5px)",
            WebkitBackdropFilter: "blur(7.5px)",
            boxShadow:
              "-1px 1px 2px 0 #283044 inset, 0 4px 40px 0 rgba(0, 0, 0, 0.25)",
          }}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="22"
            height="24"
            viewBox="0 0 22 24"
            fill="none"
          >
            <path
              d="M20.2618 3.57562C20.5779 3.57562 20.8811 3.70119 21.1046 3.92471C21.3281 4.14823 21.4537 4.45138 21.4537 4.76749C21.4537 5.08359 21.3281 5.38675 21.1046 5.61027C20.8811 5.83379 20.5779 5.95936 20.2618 5.95936H19.07L19.0664 6.04398L17.9544 21.6229C17.9116 22.2243 17.6424 22.7872 17.2012 23.1981C16.76 23.609 16.1795 23.8375 15.5766 23.8374H5.87593C5.27301 23.8375 4.69248 23.609 4.25127 23.1981C3.81006 22.7872 3.54095 22.2243 3.49814 21.6229L2.38613 6.04517L2.38374 5.95936H1.19187C0.875768 5.95936 0.57261 5.83379 0.349091 5.61027C0.125572 5.38675 0 5.08359 0 4.76749C0 4.45138 0.125572 4.14823 0.349091 3.92471C0.57261 3.70119 0.875768 3.57562 1.19187 3.57562H20.2618ZM13.1106 0C13.4267 0 13.7299 0.125572 13.9534 0.349091C14.1769 0.57261 14.3025 0.875768 14.3025 1.19187C14.3025 1.50798 14.1769 1.81113 13.9534 2.03465C13.7299 2.25817 13.4267 2.38374 13.1106 2.38374H8.3431C8.027 2.38374 7.72384 2.25817 7.50032 2.03465C7.2768 1.81113 7.15123 1.50798 7.15123 1.19187C7.15123 0.875768 7.2768 0.57261 7.50032 0.349091C7.72384 0.125572 8.027 0 8.3431 0H13.1106Z"
              fill="white"
            />
          </svg>
        </button>
      )}

      {/* Export Button - Floating (hidden on mobile) */}
      <button
        className="export-button-glassmorphism"
        onClick={handleExport}
        title={t("common.export") || "Export"}
        style={{
          position: "fixed",
          top: "64px",
          right: "90px",
          zIndex: 1051,
          display: isMobile ? 'none' : 'flex',
          width: "49px",
          height: "49px",
          borderRadius: "50%",
          background:
            "linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)",
          border: "1px solid rgba(255, 255, 255, 0.08)",
          color: "rgba(255, 255, 255, 0.8)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
          backdropFilter: "blur(7.5px)",
          WebkitBackdropFilter: "blur(7.5px)",
          boxShadow:
            "-1px 1px 2px 0 #283044 inset, 0 4px 40px 0 rgba(0, 0, 0, 0.25)",
        }}
      >
        <svg
          width="24"
          height="24"
          viewBox="71 63 18 26"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M71 87.1914C71 86.8267 71.145 86.477 71.403 86.2191C71.661 85.9613 72.011 85.8164 72.3759 85.8164H87.969C88.3339 85.8164 88.6838 85.9613 88.9418 86.2191C89.1999 86.477 89.3448 86.8267 89.3448 87.1914C89.3448 87.5561 89.1999 87.9058 88.9418 88.1637C88.6838 88.4215 88.3339 88.5664 87.969 88.5664H72.3759C72.011 88.5664 71.661 88.4215 71.403 88.1637C71.145 87.9058 71 87.5561 71 87.1914Z"
            fill="white"
          />
          <path
            d="M73.2729 77.3453C73.1377 77.2194 73.0293 77.0676 72.9541 76.8989C72.8789 76.7303 72.8384 76.5482 72.8352 76.3636C72.8319 76.1789 72.8659 75.9956 72.9351 75.8243C73.0043 75.6531 73.1073 75.4976 73.2379 75.367C73.3686 75.2365 73.5242 75.1335 73.6955 75.0644C73.8669 74.9952 74.0504 74.9613 74.2351 74.9645C74.4198 74.9678 74.602 75.0082 74.7708 75.0833C74.9396 75.1585 75.0915 75.2668 75.2174 75.4019L79.29 79.4719V65.3736C79.29 65.0089 79.4349 64.6592 79.6929 64.4013C79.951 64.1435 80.3009 63.9986 80.6658 63.9986C81.0307 63.9986 81.3807 64.1435 81.6387 64.4013C81.8967 64.6592 82.0417 65.0089 82.0417 65.3736V79.4719L86.1142 75.4019C86.2402 75.2668 86.3921 75.1585 86.5609 75.0833C86.7296 75.0082 86.9118 74.9678 87.0966 74.9645C87.2813 74.9613 87.4648 74.9952 87.6361 75.0644C87.8074 75.1335 87.9631 75.2365 88.0937 75.367C88.2244 75.4976 88.3274 75.6531 88.3966 75.8243C88.4658 75.9956 88.4997 76.1789 88.4965 76.3636C88.4932 76.5482 88.4528 76.7303 88.3776 76.8989C88.3024 77.0676 88.194 77.2194 88.0588 77.3453L81.6381 83.7619C81.3801 84.0194 81.0304 84.1641 80.6658 84.1641C80.3012 84.1641 79.9515 84.0194 79.6936 83.7619L73.2729 77.3453Z"
            fill="white"
          />
        </svg>
      </button>

      <Card style={{ marginTop: '45px', marginBottom: '0', background: 'transparent', border: 'none', boxShadow: 'none' }}>
        <CardHeader style={{ background: 'transparent', border: 'none', padding: '0', marginBottom: '0', marginTop: isMobile ? '15px' : '60px' }}>
          <p className="text-muted mb-0">
            {t('calls.allCalls')}: {t('calls.total')}: {totalCalls} {t('calls.calls')} / {operators.length} {t('dashboard.activeSpeakers')}
          </p>
        </CardHeader>
        <CardBody ref={cardBodyRef} style={{ background: 'transparent', padding: '0', marginBottom: '0' }}>
        {console.log('🎨 Render check:', { columnsLength: columns.length, callsLength: calls.length, loadingCalls })}

        {loadingCalls ? (
          <div className="text-center py-4">
            <div className="spinner-border text-primary" role="status">
              <span className="visually-hidden">{t('calls.loading')}</span>
            </div>
          </div>
        ) : calls.length > 0 ? (
          <>
            {isMobile ? (
              /* Mobile Card View */
              <div className="calls-mobile-view" style={{ marginBottom: '0', paddingBottom: '0' }}>
                {calls.map((call) => (
                  <CallCard
                    key={call.id}
                    call={call}
                    columns={columns}
                    activeFilters={activeFilters}
                    onCallClick={handleRowClick}
                  />
                ))}
              </div>
            ) : (
              /* Desktop Table View */
              <div style={{ marginBottom: '0', paddingBottom: '0' }}>
                <MemoizedGrid
                  gridKey={`${i18n.language}-${columns.length}`}
                  gridRef={gridRef}
                  columns={gridColumns}
                  data={gridData}
                />
              </div>
            )}

            {/* Custom Pagination */}
            <div className={`${isMobile ? 'flex-column gap-2' : 'd-flex justify-content-between'} align-items-center mt-3 custom-pagination`} style={{ marginBottom: isMobile ? '75px' : '0', paddingBottom: '0', display: 'flex' }}>
              <div style={{ fontSize: isMobile ? 'var(--font-size-xs)' : 'inherit', textAlign: isMobile ? 'center' : 'left' }}>
                {t('common.showing')} {((currentPage - 1) * 50) + 1}-{Math.min(currentPage * 50, totalCalls)} / {totalCalls}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Button
                  variant="outline-primary"
                  size="sm"
                  disabled={currentPage === 1}
                  onClick={() => handlePageChange(currentPage - 1)}
                >
                  {isMobile ? '←' : t('common.previous')}
                </Button>
                <span style={{ fontSize: isMobile ? 'var(--font-size-sm)' : 'inherit' }}>
                  {currentPage}/{Math.ceil(totalCalls / 50)}
                </span>
                <Button
                  variant="outline-primary"
                  size="sm"
                  disabled={currentPage >= Math.ceil(totalCalls / 50)}
                  onClick={() => handlePageChange(currentPage + 1)}
                >
                  {isMobile ? '→' : t('common.next')}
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
      <Modal show={showContentModal} onHide={handleModalClose} size="xl" centered contentClassName="rounded-modal" dialogClassName="wide-modal">
        <Modal.Body style={{
          maxHeight: isMobile ? 'calc(100dvh - 60px)' : '92vh',
          overflowY: isMobile ? 'auto' : 'hidden',
          padding: isMobile ? '12px' : '15px',
          paddingBottom: isMobile ? 'calc(120px + env(safe-area-inset-bottom, 0px))' : '15px',
          background: 'var(--bs-body-bg)',
          display: isMobile ? 'flex' : 'block',
          flexDirection: 'column',
          WebkitOverflowScrolling: 'touch'
        }}>
          {/* Instagram Header - Only show for Instagram chats */}
          {modalContent.callId && modalContent.sourceType === 'instagram' && (
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              paddingBottom: '12px',
              marginBottom: '12px',
              borderBottom: '1px solid rgba(255, 255, 255, 0.1)'
            }}>
              <div style={{
                fontSize: 'var(--font-size-lg)',
                fontWeight: 'var(--font-weight-medium)',
                color: 'var(--bs-body-color)'
              }}>
                Instagram - {modalContent.contact || '-'}
              </div>

              {/* Action Buttons for Instagram */}
              <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                {/* Share Link Button */}
                <div style={{ position: 'relative' }}>
                  <button
                    onClick={copyShareLink}
                    style={{
                      width: '22px',
                      height: '22px',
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
                    title={t('common.shareLink') || 'Share link'}
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="18" cy="5" r="3"></circle>
                      <circle cx="6" cy="12" r="3"></circle>
                      <circle cx="18" cy="19" r="3"></circle>
                      <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
                      <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
                    </svg>
                  </button>
                  {showShareTooltip && (
                    <div style={{
                      position: 'absolute',
                      top: '100%',
                      left: '50%',
                      transform: 'translateX(-50%)',
                      marginTop: '6px',
                      padding: '6px 12px',
                      background: 'rgba(30, 41, 59, 0.95)',
                      color: 'var(--bs-body-color)',
                      borderRadius: '4px',
                      fontSize: 'var(--font-size-xs)',
                      fontWeight: 'var(--font-weight-medium)',
                      whiteSpace: 'nowrap',
                      zIndex: 1000,
                      animation: 'fadeInDown 0.2s ease-in-out',
                      border: '1px solid rgba(255, 255, 255, 0.1)'
                    }}>
                      {t('common.linkCopied') || 'Link copied!'}
                    </div>
                  )}
                </div>

                {/* Copy Transcription Button */}
                <div style={{ position: 'relative' }}>
                  <button
                    onClick={() => {
                      const messages = parseTranscription(modalContent.content);
                      const formattedText = messages.map(msg => {
                        const speaker = msg.speaker === 'operator' ? t('calls.operator') : t('calls.caller');
                        const timestamp = msg.timestamp ? msg.timestamp.replace(/[()]/g, '') : '';
                        return `${timestamp} ${speaker}\n${msg.text}`;
                      }).join('\n\n');
                      navigator.clipboard.writeText(formattedText);
                      setShowCopyTooltip(true);
                      setTimeout(() => setShowCopyTooltip(false), 2000);
                    }}
                    style={{
                      width: '22px',
                      height: '22px',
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
                  {showCopyTooltip && (
                    <div style={{
                      position: 'absolute',
                      top: '100%',
                      left: '50%',
                      transform: 'translateX(-50%)',
                      marginTop: '6px',
                      padding: '6px 12px',
                      background: 'rgba(30, 41, 59, 0.95)',
                      color: 'var(--bs-body-color)',
                      borderRadius: '4px',
                      fontSize: 'var(--font-size-xs)',
                      fontWeight: 'var(--font-weight-medium)',
                      whiteSpace: 'nowrap',
                      zIndex: 1000,
                      animation: 'fadeInDown 0.2s ease-in-out',
                      border: '1px solid rgba(255, 255, 255, 0.1)'
                    }}>
                      {t('common.copied')}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Audio Player - Only show for phone calls, not Instagram chats, and only on Transcription tab for mobile */}
          {modalContent.callId && modalContent.sourceType !== 'instagram' && (!isMobile || activeModalTab === 'transcription') && (
            <div className="audio-player-container" style={{
              background: 'var(--bs-body-bg)',
              paddingBottom: '15px',
              marginBottom: '15px',
              borderBottom: '1px solid rgba(255, 255, 255, 0.1)'
            }}>
              {/* Title and Action Buttons */}
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '9px'
              }}>
                <div style={{
                  fontSize: 'var(--font-size-lg)',
                  fontWeight: 'var(--font-weight-medium)',
                  color: 'var(--bs-body-color)'
                }}>
                  {modalContent.sourceType === 'instagram'
                    ? `Instagram - ${modalContent.contact || '-'}`
                    : `${t('calls.recording')} - ${modalContent.contact || '-'}`
                  }
                </div>

                {/* Action Buttons */}
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  {/* Share Link Button */}
                  <div style={{ position: 'relative' }}>
                    <button
                      onClick={copyShareLink}
                      style={{
                        width: '22px',
                        height: '22px',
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
                      title={t('common.shareLink') || 'Share link'}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="18" cy="5" r="3"></circle>
                        <circle cx="6" cy="12" r="3"></circle>
                        <circle cx="18" cy="19" r="3"></circle>
                        <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
                        <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
                      </svg>
                    </button>
                    {showShareTooltip && (
                      <div style={{
                        position: 'absolute',
                        top: '100%',
                        left: '50%',
                        transform: 'translateX(-50%)',
                        marginTop: '6px',
                        padding: '6px 12px',
                        background: 'rgba(30, 41, 59, 0.95)',
                        color: 'var(--bs-body-color)',
                        borderRadius: '4px',
                        fontSize: 'var(--font-size-xs)',
                        fontWeight: 'var(--font-weight-medium)',
                        whiteSpace: 'nowrap',
                        zIndex: 1000,
                        animation: 'fadeInDown 0.2s ease-in-out',
                        border: '1px solid rgba(255, 255, 255, 0.1)'
                      }}>
                        {t('common.linkCopied') || 'Link copied!'}
                      </div>
                    )}
                  </div>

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
                        width: '22px',
                        height: '22px',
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
                        marginTop: '6px',
                        padding: '6px 12px',
                        background: 'rgba(30, 41, 59, 0.95)',
                        color: 'var(--bs-body-color)',
                        borderRadius: '4px',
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
                      width: '22px',
                      height: '22px',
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
                      minWidth: '68px',
                      height: '27px',
                      borderRadius: '14px',
                      border: 'none',
                      background: '#3b82f6',
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '4px',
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
                        <div className="spinner-border spinner-border-sm" role="status" style={{ width: '10px', height: '10px' }}>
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
                borderRadius: '9px',
                padding: '12px',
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
                  marginTop: '6px'
                }}
              >
                0:00
              </div>

              {/* Analysis Timeline - Visual map of insights */}
              {messageAnalysis?.message_analyses?.length > 0 && wavesurfer && (
                <div style={{
                  marginTop: '9px',
                  padding: '8px 16px',
                  background: 'rgba(30, 41, 59, 0.4)',
                  borderRadius: '8px',
                  position: 'relative'
                }}>
                  {/* Timeline bar */}
                  <div style={{
                    height: '3px',
                    background: 'rgba(255, 255, 255, 0.1)',
                    borderRadius: '2px',
                    position: 'relative'
                  }}>
                    {/* Analysis markers */}
                    {messageAnalysis.message_analyses.map((item, idx) => {
                      // Get timestamp for this message
                      const messages = parseTranscription(modalContent.content);
                      const msg = messages[item.message_index];
                      if (!msg?.timestamp) return null;

                      const seconds = parseTimestampToSeconds(msg.timestamp);
                      const duration = wavesurfer.getDuration() || 1;
                      const position = Math.min((seconds / duration) * 100, 100);

                      // Colors by type
                      const markerColors = {
                        objection: { bg: '#ef4444', glow: 'rgba(239, 68, 68, 0.5)' },
                        incorrect: { bg: '#ef4444', glow: 'rgba(239, 68, 68, 0.5)' },
                        correct: { bg: '#22c55e', glow: 'rgba(34, 197, 94, 0.5)' },
                        recommendation: { bg: '#f59e0b', glow: 'rgba(245, 158, 11, 0.5)' },
                        insight: { bg: '#3b82f6', glow: 'rgba(59, 130, 246, 0.5)' }
                      };
                      const icons = {
                        objection: 'solar:danger-circle-bold',
                        incorrect: 'solar:close-circle-bold',
                        correct: 'solar:check-circle-bold',
                        recommendation: 'solar:lightbulb-bolt-bold',
                        insight: 'solar:info-circle-bold'
                      };

                      const firstAnalysis = item.analyses?.[0];
                      if (!firstAnalysis) return null;

                      const color = markerColors[firstAnalysis.type] || markerColors.insight;
                      const icon = icons[firstAnalysis.type] || icons.insight;

                      // Parse badge from text
                      const hasSeparator = firstAnalysis.text.includes('|||');
                      const badge = hasSeparator ? firstAnalysis.text.split('|||')[0] : firstAnalysis.text;

                      return (
                        <div
                          key={idx}
                          onClick={(e) => {
                            e.stopPropagation();
                            e.preventDefault();

                            const messageEl = transcriptionMessagesRef.current[item.message_index];
                            const container = dialogColumnRef.current;
                            if (!messageEl || !container) return;

                            // Highlight the message
                            setHighlightedMessageIndex(item.message_index);

                            // Calculate offset from message to scroll container
                            let offset = 0;
                            let el = messageEl;
                            while (el && el !== container) {
                              offset += el.offsetTop;
                              el = el.offsetParent;
                            }

                            // Scroll to center the message
                            const targetScroll = offset - (container.clientHeight / 2) + (messageEl.offsetHeight / 2);
                            container.scrollTop = Math.max(0, targetScroll);

                            // Remove highlight after 2 seconds
                            setTimeout(() => setHighlightedMessageIndex(null), 2000);
                          }}
                          title={badge}
                          style={{
                            position: 'absolute',
                            left: `${position}%`,
                            top: '50%',
                            transform: 'translate(-50%, -50%)',
                            cursor: 'pointer',
                            zIndex: 10,
                            transition: 'transform 0.2s'
                          }}
                          onMouseEnter={(e) => e.currentTarget.style.transform = 'translate(-50%, -50%) scale(1.3)'}
                          onMouseLeave={(e) => e.currentTarget.style.transform = 'translate(-50%, -50%) scale(1)'}
                        >
                          <div style={{
                            width: '15px',
                            height: '15px',
                            borderRadius: '50%',
                            background: color.bg,
                            boxShadow: `0 0 8px ${color.glow}`,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center'
                          }}>
                            <IconifyIcon icon={icon} width={12} height={12} style={{ color: 'white' }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Legend */}
                  <div style={{
                    display: 'flex',
                    gap: '9px',
                    marginTop: '6px',
                    justifyContent: 'center',
                    flexWrap: 'wrap'
                  }}>
                    {[
                      { type: 'correct', label: t('calls.timelineCorrect'), color: '#22c55e' },
                      { type: 'objection', label: t('calls.timelineObjection'), color: '#ef4444' },
                      { type: 'incorrect', label: t('calls.timelineIncorrect'), color: '#ef4444' },
                      { type: 'recommendation', label: t('calls.timelineRecommendation'), color: '#f59e0b' }
                    ].map(item => {
                      const hasType = messageAnalysis.message_analyses.some(m =>
                        m.analyses?.some(a => a.type === item.type || (item.type === 'objection' && a.type === 'incorrect'))
                      );
                      if (!hasType) return null;
                      return (
                        <div key={item.type} style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                          <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: item.color }} />
                          <span style={{ fontSize: 'var(--font-size-xs)', color: 'rgba(255,255,255,0.6)' }}>{item.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Four Column Layout: Column Values (Left) + Analyze (Analysis) + Dialog (Transcription) + AI Chat (Right) */}
          <Row style={{
            flex: isMobile ? 1 : 'none',
            height: isMobile ? '100%' : (modalContent.callId && modalContent.sourceType !== 'instagram' ? 'calc(92vh - 280px)' : 'calc(92vh - 120px)'),
            minHeight: 0
          }}>
            {/* Left Column - Column Values */}
            <Col md={2} style={{
              overflowY: 'auto',
              padding: isMobile ? '0' : undefined,
              paddingRight: isMobile ? '0' : '9px',
              borderRight: isMobile ? 'none' : '1px solid rgba(255, 255, 255, 0.1)',
              height: '100%',
              display: isMobile && activeModalTab !== 'values' ? 'none' : 'block'
            }}>
              {modalContent.callId && (() => {
                // Find the call from calls array or use sharedCall (fetched from URL)
                const currentCall = calls.find(c => c.id === modalContent.callId) || sharedCall;
                console.log('🔍 Pills Debug:', {
                  callId: modalContent.callId,
                  currentCall,
                  sharedCall,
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
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    {/* Header - Only show on mobile */}
                    {isMobile && (
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        marginBottom: '9px',
                        paddingBottom: '9px',
                        borderBottom: '1px solid rgba(255, 255, 255, 0.1)'
                      }}>
                        <div style={{
                          width: '24px',
                          height: '24px',
                          borderRadius: '6px',
                          background: 'linear-gradient(135deg, #3b82f6, #2563eb)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}>
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <path d="M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z" fill="white"/>
                          </svg>
                        </div>
                        <div>
                          <div style={{ fontSize: 'var(--font-size-base)', fontWeight: 'var(--font-weight-medium)', color: 'var(--bs-body-color)' }}>
                            {t('calls.callDetails')}
                          </div>
                          <div style={{ fontSize: 'var(--font-size-xs)', color: 'rgba(255, 255, 255, 0.5)' }}>
                            {filteredColumns.length} {t('calls.parameters')}
                          </div>
                        </div>
                      </div>
                    )}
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

                      // Special handling for source_type - translate to user's language
                      if (col.column_name === 'source_type' && value && value !== '-') {
                        let sourceType = value;
                        let direction = 'outgoing';

                        if (value.includes('|')) {
                          const parts = value.split('|');
                          sourceType = parts[0];
                          direction = parts[1] || 'outgoing';
                        }

                        // Translate call source types
                        if (sourceType === 'call') {
                          value = direction === 'incoming'
                            ? t('filters.incomingCall')
                            : t('filters.outgoingCall');
                        } else if (sourceType === 'instagram') {
                          const directionLabel = direction === 'incoming'
                            ? t('filters.incoming')
                            : t('filters.outgoing');
                          value = `Instagram - ${directionLabel}`;
                        }
                      }

                      // Special handling for quality score columns - show percentage format
                      const qualityColumnsMaxScores = {
                        opening_score: 10,
                        discovery_score: 25,
                        presentation_score: 30,
                        objection_score: 20,
                        closing_score: 15,
                        total_score: 100
                      };

                      const maxScore = qualityColumnsMaxScores[col.column_name];
                      if (maxScore && value !== null && value !== undefined && value !== '-') {
                        const score = parseFloat(value);
                        if (!isNaN(score)) {
                          const percentage = (score / maxScore) * 100;
                          value = `${percentage.toFixed(0)}%`;
                        }
                      }

                      return (
                        <div
                          key={col.id}
                          onClick={() => handleColumnClick(col.column_name)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '6px',
                            background: 'rgba(30, 41, 59, 0.3)',
                            border: '1px solid rgba(255, 255, 255, 0.1)',
                            borderRadius: '6px',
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
                              width: '27px',
                              height: '27px',
                              borderRadius: '6px',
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
                              {getColumnTitle(col, t, i18n.language)}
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

            {/* Analyze Column - Per-message analysis */}
            <Col md={3} style={{
              overflowY: 'auto',
              paddingLeft: isMobile ? '0' : '9px',
              paddingRight: isMobile ? '0' : '9px',
              borderRight: isMobile ? 'none' : '1px solid rgba(255, 255, 255, 0.1)',
              height: '100%',
              display: isMobile && activeModalTab !== 'analyze' ? 'none' : 'block'
            }}
            ref={analyzeColumnRef}
            onScroll={handleAnalyzeScroll}
            >
              <div style={{
                background: 'rgba(30, 41, 59, 0.3)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '9px',
                padding: '12px',
                minHeight: '75px'
              }}>
                {/* Header */}
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  marginBottom: '9px',
                  paddingBottom: '9px',
                  borderBottom: '1px solid rgba(255, 255, 255, 0.1)'
                }}>
                  <div style={{
                    width: '24px',
                    height: '24px',
                    borderRadius: '6px',
                    background: 'linear-gradient(135deg, #f59e0b, #d97706)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    <IconifyIcon icon="solar:chart-2-outline" width={18} height={18} style={{ color: 'white' }} />
                  </div>
                  <div>
                    <div style={{ fontSize: 'var(--font-size-base)', fontWeight: 'var(--font-weight-medium)', color: 'var(--bs-body-color)' }}>
                      {t('calls.analyzeCall') || 'Analyze'}
                    </div>
                    <div style={{ fontSize: 'var(--font-size-xs)', color: 'rgba(255, 255, 255, 0.5)' }}>
                      {messageAnalysisLoading ? (t('common.loading') || 'Loading...') :
                       messageAnalysis?.message_analyses?.length ? `${messageAnalysis.message_analyses.length} ${t('calls.insights') || 'insights'}` :
                       t('calls.noAnalysis') || 'No analysis'}
                    </div>
                  </div>
                </div>

                {/* Loading state */}
                {messageAnalysisLoading && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 0' }}>
                    <div className="spinner-border spinner-border-sm" role="status" style={{ color: '#f59e0b' }}>
                      <span className="visually-hidden">{t('common.loading')}</span>
                    </div>
                    <span style={{ marginLeft: '6px', color: 'rgba(255, 255, 255, 0.6)', fontSize: 'var(--font-size-sm)' }}>
                      {t('calls.analyzingCall') || 'Analyzing...'}
                    </span>
                  </div>
                )}

                {/* Analysis items - synced with messages */}
                {!messageAnalysisLoading && modalContent.isChat && parseTranscription(modalContent.content).map((message, index) => {
                  const analysis = getAnalysisForMessage(index);
                  const objectionMatch = getObjectionMatchForMessage(index);
                  const isExpanded = expandedAnalyses[index];
                  const hasContent = analysis?.analyses?.length > 0 || objectionMatch;
                  // Use calculated height from Dialog column
                  const height = messageHeights[index] || messageHeights[String(index)] || 60;

                  return (
                    <div
                      key={index}
                      style={{
                        minHeight: `${height}px`,
                        marginBottom: '3px',
                        padding: '3px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '3px'
                      }}
                    >
                      {/* Objection match badge */}
                      {objectionMatch && (
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '6px 10px',
                          background: 'rgba(239, 68, 68, 0.2)',
                          border: '1px solid rgba(239, 68, 68, 0.4)',
                          borderRadius: '6px',
                          fontSize: 'var(--font-size-xs)'
                        }}>
                          <IconifyIcon icon="solar:danger-triangle-outline" width={14} height={14} style={{ color: '#ef4444' }} />
                          <span style={{ color: '#fca5a5', fontWeight: '500' }}>
                            {objectionMatch.category}
                          </span>
                          {objectionMatch.handling_score !== null && (
                            <span style={{ color: 'rgba(255, 255, 255, 0.6)', marginLeft: 'auto' }}>
                              {objectionMatch.handling_score}%
                            </span>
                          )}
                        </div>
                      )}

                      {/* Analysis items - Badge + Collapse format */}
                      {analysis?.analyses?.map((item, itemIdx) => {
                        const colors = {
                          objection: { bg: 'rgba(239, 68, 68, 0.15)', border: 'rgba(239, 68, 68, 0.4)', text: '#fca5a5' },
                          incorrect: { bg: 'rgba(239, 68, 68, 0.15)', border: 'rgba(239, 68, 68, 0.4)', text: '#fca5a5' },
                          correct: { bg: 'rgba(34, 197, 94, 0.15)', border: 'rgba(34, 197, 94, 0.4)', text: '#86efac' },
                          recommendation: { bg: 'rgba(251, 191, 36, 0.15)', border: 'rgba(251, 191, 36, 0.4)', text: '#fcd34d' },
                          insight: { bg: 'rgba(59, 130, 246, 0.15)', border: 'rgba(59, 130, 246, 0.4)', text: '#93c5fd' }
                        };
                        const icons = {
                          objection: 'solar:danger-circle-outline',
                          incorrect: 'solar:close-circle-outline',
                          correct: 'solar:check-circle-outline',
                          recommendation: 'solar:lightbulb-outline',
                          insight: 'solar:info-circle-outline'
                        };

                        const c = colors[item.type] || colors.insight;
                        const icon = icons[item.type] || icons.insight;

                        // Parse badge|||detail format
                        const hasSeparator = item.text.includes('|||');
                        const [badge, detail] = hasSeparator ? item.text.split('|||') : [item.text, null];
                        const hasDetail = detail && detail.trim().length > 0;
                        const isItemExpanded = expandedAnalyses[`${index}-${itemIdx}`];

                        return (
                          <div
                            key={itemIdx}
                            style={{
                              background: c.bg,
                              border: `1px solid ${c.border}`,
                              borderRadius: '8px',
                              overflow: 'hidden'
                            }}
                          >
                            {/* Badge header */}
                            <div
                              onClick={() => hasDetail && toggleAnalysisExpanded(`${index}-${itemIdx}`)}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px',
                                padding: '8px 12px',
                                cursor: hasDetail ? 'pointer' : 'default'
                              }}
                            >
                              <IconifyIcon icon={icon} width={16} height={16} style={{ color: c.text, flexShrink: 0 }} />
                              <span style={{ color: c.text, fontSize: 'var(--font-size-sm)', fontWeight: '500', flex: 1 }}>{badge}</span>
                              {hasDetail && (
                                <IconifyIcon
                                  icon={isItemExpanded ? 'solar:alt-arrow-up-linear' : 'solar:alt-arrow-down-linear'}
                                  width={14} height={14}
                                  style={{ color: 'rgba(255,255,255,0.5)', flexShrink: 0 }}
                                />
                              )}
                            </div>
                            {/* Expandable detail */}
                            {hasDetail && isItemExpanded && (
                              <div style={{ padding: '10px 12px', borderTop: `1px solid ${c.border}`, background: 'rgba(0,0,0,0.2)' }}>
                                <p style={{ margin: 0, color: 'rgba(255,255,255,0.85)', fontSize: 'var(--font-size-xs)', lineHeight: '1.5' }}>{detail}</p>
                              </div>
                            )}
                            {item.category && (
                              <div style={{ padding: '4px 12px 8px', fontSize: 'var(--font-size-xs)', color: 'rgba(255,255,255,0.5)' }}>#{item.category}</div>
                            )}
                          </div>
                        );
                      })}

                      {/* Empty placeholder for alignment */}
                      {!hasContent && (
                        <div style={{ height: '100%', minHeight: '38px' }} />
                      )}
                    </div>
                  );
                })}

                {/* Error state */}
                {!messageAnalysisLoading && messageAnalysis?.error && (
                  <div style={{
                    padding: '9px',
                    background: 'rgba(239, 68, 68, 0.1)',
                    borderRadius: '6px',
                    color: '#fca5a5',
                    fontSize: 'var(--font-size-sm)'
                  }}>
                    {messageAnalysis.error}
                  </div>
                )}
              </div>
            </Col>

            {/* Dialog Column - Transcription */}
            <Col md={4} style={{
              paddingLeft: isMobile ? '0' : '9px',
              height: '100%',
              display: isMobile && activeModalTab !== 'transcription' ? 'none' : 'block'
            }}>
              <div
                ref={dialogColumnRef}
                onScroll={handleDialogScroll}
                style={{
                  overflowY: 'auto',
                  height: '100%'
                }}
              >
              {modalContent.isChat ? (
            <div className="transcription-container" style={{
              background: 'rgba(30, 41, 59, 0.3)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '9px',
              padding: '15px',
              paddingBottom: '22px',
              minHeight: '75px'
            }}>
              {parseTranscription(modalContent.content).map((message, index) => {
                const isPlaying = currentPlayingMessageIndex === index;
                const isHighlighted = highlightedMessageIndex === index;
                const analysis = getAnalysisForMessage(index);
                const hasAnalysis = analysis?.analyses?.length > 0;

                // Analysis background colors
                const analysisColors = {
                  objection: { bg: 'rgba(239, 68, 68, 0.08)', border: 'rgba(239, 68, 68, 0.25)' },
                  incorrect: { bg: 'rgba(239, 68, 68, 0.08)', border: 'rgba(239, 68, 68, 0.25)' },
                  correct: { bg: 'rgba(34, 197, 94, 0.08)', border: 'rgba(34, 197, 94, 0.25)' },
                  recommendation: { bg: 'rgba(251, 191, 36, 0.08)', border: 'rgba(251, 191, 36, 0.25)' },
                  insight: { bg: 'rgba(59, 130, 246, 0.08)', border: 'rgba(59, 130, 246, 0.25)' }
                };
                const primaryType = hasAnalysis ? analysis.analyses[0]?.type : null;
                const analysisStyle = primaryType ? analysisColors[primaryType] : null;

                // Determine background and border based on state
                let background = 'transparent';
                let border = '1px solid transparent';

                if (isHighlighted) {
                  background = 'rgba(251, 191, 36, 0.2)';
                  border = '1px solid rgba(251, 191, 36, 0.5)';
                } else if (isPlaying) {
                  background = 'rgba(59, 130, 246, 0.15)';
                  border = '1px solid rgba(59, 130, 246, 0.3)';
                } else if (analysisStyle) {
                  background = analysisStyle.bg;
                  border = `1px solid ${analysisStyle.border}`;
                }

                return (
                  <div
                    key={index}
                    ref={(el) => transcriptionMessagesRef.current[index] = el}
                    onClick={() => handleMessageClick(message.timestamp)}
                    style={{
                      display: 'flex',
                      gap: '6px',
                      marginBottom: '3px',
                      cursor: message.timestamp && wavesurfer ? 'pointer' : 'default',
                      padding: '3px',
                      borderRadius: '4px',
                      transition: 'all 0.3s',
                      background: background,
                      border: border
                    }}
                    onMouseEnter={(e) => {
                      if (message.timestamp && wavesurfer && !isPlaying && !isHighlighted && !analysisStyle) {
                        e.currentTarget.style.background = 'rgba(255, 255, 255, 0.05)';
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (!isPlaying && !isHighlighted) {
                        e.currentTarget.style.background = analysisStyle ? analysisStyle.bg : 'transparent';
                        e.currentTarget.style.borderColor = analysisStyle ? analysisStyle.border : 'transparent';
                      }
                    }}
                  >
                  {/* Timestamp with icons */}
                  <div style={{
                    fontSize: 'var(--font-size-xs)',
                    color: 'rgba(255, 255, 255, 0.5)',
                    minWidth: '45px',
                    marginTop: '2px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '3px'
                  }}>
                    <div>
                      {message.timestamp ? message.timestamp.replace(/[()]/g, '').split('-')[0] : ''}
                    </div>
                    {/* Mention icons */}
                    {message.mentions && message.mentions.length > 0 && (
                      <div style={{
                        display: 'flex',
                        gap: '3px',
                        flexWrap: 'wrap'
                      }}>
                        {message.mentions.map((mention, idx) => (
                          <div
                            key={idx}
                            style={{
                              width: '21px',
                              height: '21px',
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
                            <IconifyIcon icon={mention.icon} width={16} height={16} />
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
                      color: message.speaker === 'operator' ? '#BEFF1D' : '#3b82f6',
                      marginBottom: '3px'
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
              </div>
            </Col>

            {/* Right Column - AI Chat */}
            <Col md={3} style={{
              display: isMobile && activeModalTab !== 'assistant' ? 'none' : 'flex',
              flexDirection: 'column',
              padding: isMobile ? '0' : undefined,
              paddingLeft: isMobile ? '0' : '9px',
              borderLeft: isMobile ? 'none' : '1px solid rgba(255, 255, 255, 0.1)',
              height: '100%'
            }}>
              {/* Chat Header */}
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                marginBottom: '9px',
                paddingBottom: '9px',
                borderBottom: '1px solid rgba(255, 255, 255, 0.1)'
              }}>
                <div style={{
                  width: '24px',
                  height: '24px',
                  borderRadius: '6px',
                  background: 'linear-gradient(135deg, #8b5cf6, #6366f1)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M12 2C6.48 2 2 6.48 2 12C2 17.52 6.48 22 12 22C17.52 22 22 17.52 22 12C22 6.48 17.52 2 12 2ZM12 20C7.59 20 4 16.41 4 12C4 7.59 7.59 4 12 4C16.41 4 20 7.59 20 12C20 16.41 16.41 20 12 20ZM15.88 8.29L10 14.17L8.12 12.29C7.73 11.9 7.1 11.9 6.71 12.29C6.32 12.68 6.32 13.31 6.71 13.7L9.3 16.29C9.69 16.68 10.32 16.68 10.71 16.29L17.29 9.71C17.68 9.32 17.68 8.69 17.29 8.3C16.9 7.9 16.27 7.9 15.88 8.29Z" fill="white"/>
                  </svg>
                </div>
                <div>
                  <div style={{ fontSize: 'var(--font-size-base)', fontWeight: 'var(--font-weight-medium)', color: 'var(--bs-body-color)' }}>
                    {t('calls.aiAssistant')}
                  </div>
                  <div style={{ fontSize: 'var(--font-size-xs)', color: 'rgba(255, 255, 255, 0.5)' }}>
                    {t('calls.askAboutConversation')}
                  </div>
                </div>
              </div>

              {/* Messages Container */}
              <div
                ref={aiChatContainerRef}
                style={{
                  flex: 1,
                  overflowY: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '9px',
                  paddingRight: '6px',
                  marginBottom: '9px'
                }}
              >
                {aiChatMessages.length === 0 ? (
                  <div style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    height: '100%',
                    color: 'rgba(255, 255, 255, 0.4)',
                    textAlign: 'center',
                    padding: '15px'
                  }}>
                    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ marginBottom: '9px', opacity: 0.5 }}>
                      <path d="M20 2H4C2.9 2 2 2.9 2 4V22L6 18H20C21.1 18 22 17.1 22 16V4C22 2.9 21.1 2 20 2ZM20 16H6L4 18V4H20V16Z" fill="currentColor"/>
                      <path d="M7 9H17V11H7V9ZM7 12H14V14H7V12Z" fill="currentColor"/>
                    </svg>
                    <div style={{ fontSize: 'var(--font-size-sm)' }}>
                      {t('calls.aiChatPlaceholder')}
                    </div>
                    <div style={{ fontSize: 'var(--font-size-xs)', marginTop: '6px' }}>
                      {t('calls.aiChatExamples')}
                    </div>
                  </div>
                ) : (
                  aiChatMessages.map((msg, index) => (
                    <div
                      key={index}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: msg.role === 'user' ? 'flex-end' : 'flex-start'
                      }}
                    >
                      <div style={{
                        maxWidth: '90%',
                        padding: '10px 14px',
                        borderRadius: msg.role === 'user' ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
                        background: msg.role === 'user'
                          ? 'linear-gradient(135deg, #3b82f6, #2563eb)'
                          : 'rgba(30, 41, 59, 0.6)',
                        border: msg.role === 'user' ? 'none' : '1px solid rgba(255, 255, 255, 0.1)',
                        color: 'var(--bs-body-color)',
                        fontSize: 'var(--font-size-sm)',
                        lineHeight: '1.5',
                        wordBreak: 'break-word'
                      }}>
                        {msg.role === 'assistant' ? (
                          // Parse AI response for timestamps and markdown
                          (() => {
                            // Helper to render markdown (bold, newlines)
                            const renderMarkdown = (text, baseKey) => {
                              // Split by bold markers **text**
                              return text.split(/(\*\*[^*]+\*\*)/).map((segment, segIdx) => {
                                const boldMatch = segment.match(/^\*\*([^*]+)\*\*$/);
                                if (boldMatch) {
                                  return <strong key={`${baseKey}-${segIdx}`}>{boldMatch[1]}</strong>;
                                }
                                // Handle newlines
                                return segment.split('\n').map((line, lineIdx, arr) => (
                                  <span key={`${baseKey}-${segIdx}-${lineIdx}`}>
                                    {line}
                                    {lineIdx < arr.length - 1 && <br />}
                                  </span>
                                ));
                              });
                            };

                            // Split by timestamps [MM:SS] or [MM:SS-MM:SS]
                            return msg.content.split(/(\[\d{1,2}:\d{2}(?:-\d{1,2}:\d{2})?\])/).map((part, partIndex) => {
                              const timestampMatch = part.match(/^\[(\d{1,2}:\d{2})(?:-\d{1,2}:\d{2})?\]$/);
                              if (timestampMatch) {
                                return (
                                  <span
                                    key={partIndex}
                                    onClick={() => handleAiTimestampClick(timestampMatch[1])}
                                    style={{
                                      color: '#60a5fa',
                                      cursor: 'pointer',
                                      textDecoration: 'underline',
                                      fontWeight: 'var(--font-weight-medium)'
                                    }}
                                  >
                                    {part}
                                  </span>
                                );
                              }
                              return <span key={partIndex}>{renderMarkdown(part, partIndex)}</span>;
                            });
                          })()
                        ) : (
                          msg.content
                        )}
                      </div>
                    </div>
                  ))
                )}
                {aiChatLoading && (
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '10px 14px',
                    background: 'rgba(30, 41, 59, 0.6)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '16px 16px 16px 4px',
                    maxWidth: '90%'
                  }}>
                    <div className="spinner-border spinner-border-sm" role="status" style={{ width: '10px', height: '10px', color: '#8b5cf6' }}>
                      <span className="visually-hidden">{t('common.loading')}</span>
                    </div>
                    <span style={{ fontSize: 'var(--font-size-sm)', color: 'rgba(255, 255, 255, 0.6)' }}>
                      {t('calls.aiThinking')}
                    </span>
                  </div>
                )}
              </div>

              {/* Input Area */}
              <div style={{
                display: 'flex',
                gap: '6px',
                paddingTop: '9px',
                borderTop: '1px solid rgba(255, 255, 255, 0.1)',
                marginBottom: isMobile ? 'calc(100px + env(safe-area-inset-bottom, 0px))' : '0'
              }}>
                <input
                  type="text"
                  value={aiChatInput}
                  onChange={(e) => setAiChatInput(e.target.value)}
                  onKeyPress={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      sendAiChatMessage();
                    }
                  }}
                  placeholder={t('calls.aiInputPlaceholder')}
                  disabled={aiChatLoading}
                  style={{
                    flex: 1,
                    padding: '10px 14px',
                    borderRadius: '9px',
                    border: '1px solid rgba(255, 255, 255, 0.2)',
                    background: 'rgba(30, 41, 59, 0.4)',
                    color: 'var(--bs-body-color)',
                    fontSize: '12px', // Prevent iOS auto-zoom on focus
                    outline: 'none',
                    transition: 'border-color 0.2s'
                  }}
                  onFocus={(e) => e.target.style.borderColor = 'rgba(139, 92, 246, 0.5)'}
                  onBlur={(e) => e.target.style.borderColor = 'rgba(255, 255, 255, 0.2)'}
                />
                <button
                  onClick={sendAiChatMessage}
                  disabled={aiChatLoading || !aiChatInput.trim()}
                  style={{
                    padding: '10px 16px',
                    borderRadius: '9px',
                    border: 'none',
                    background: aiChatLoading || !aiChatInput.trim()
                      ? 'rgba(139, 92, 246, 0.3)'
                      : 'linear-gradient(135deg, #8b5cf6, #6366f1)',
                    color: 'white',
                    cursor: aiChatLoading || !aiChatInput.trim() ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    transition: 'all 0.2s'
                  }}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M2.01 21L23 12L2.01 3L2 10L17 12L2 14L2.01 21Z" fill="currentColor"/>
                  </svg>
                </button>
              </div>
            </Col>
          </Row>

        </Modal.Body>

        {/* Mobile Tab Navigation - Fixed at bottom like MobileBottomNav */}
        {isMobile && (
          <div style={{
            position: 'fixed',
            bottom: 'calc(32px + env(safe-area-inset-bottom, 0px))',
            left: '12px',
            right: '12px',
            zIndex: 10070,
            display: 'flex',
            gap: '6px',
            padding: '12px 16px',
            background: 'var(--bs-body-bg)',
            borderTop: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '9px'
          }}>
            <button
              onClick={() => setActiveModalTab('values')}
              style={{
                flex: 1,
                padding: '12px 8px',
                border: 'none',
                borderRadius: '8px',
                background: activeModalTab === 'values' ? 'rgba(190, 255, 29, 0.15)' : 'rgba(30, 41, 59, 0.5)',
                color: activeModalTab === 'values' ? '#BEFF1D' : 'rgba(255, 255, 255, 0.6)',
                fontSize: 'var(--font-size-sm)',
                fontWeight: activeModalTab === 'values' ? 'var(--font-weight-medium)' : 'var(--font-weight-normal)',
                cursor: 'pointer',
                transition: 'all 0.2s'
              }}
            >
              {t('calls.values') || "Ma'lumotlar"}
            </button>
            <button
              onClick={() => setActiveModalTab('transcription')}
              style={{
                flex: 1,
                padding: '12px 8px',
                border: 'none',
                borderRadius: '8px',
                background: activeModalTab === 'transcription' ? 'rgba(190, 255, 29, 0.15)' : 'rgba(30, 41, 59, 0.5)',
                color: activeModalTab === 'transcription' ? '#BEFF1D' : 'rgba(255, 255, 255, 0.6)',
                fontSize: 'var(--font-size-sm)',
                fontWeight: activeModalTab === 'transcription' ? 'var(--font-weight-medium)' : 'var(--font-weight-normal)',
                cursor: 'pointer',
                transition: 'all 0.2s'
              }}
            >
              {t('calls.transcription') || 'Suhbat'}
            </button>
            <button
              onClick={() => setActiveModalTab('assistant')}
              style={{
                flex: 1,
                padding: '12px 8px',
                border: 'none',
                borderRadius: '8px',
                background: activeModalTab === 'assistant' ? 'rgba(190, 255, 29, 0.15)' : 'rgba(30, 41, 59, 0.5)',
                color: activeModalTab === 'assistant' ? '#BEFF1D' : 'rgba(255, 255, 255, 0.6)',
                fontSize: 'var(--font-size-sm)',
                fontWeight: activeModalTab === 'assistant' ? 'var(--font-weight-medium)' : 'var(--font-weight-normal)',
                cursor: 'pointer',
                transition: 'all 0.2s'
              }}
            >
              {t('calls.aiAssistant') || 'Yordamchi'}
            </button>
          </div>
        )}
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
        .wide-modal {
          max-width: 85vw !important;
          width: 85vw !important;
        }
        @media (max-width: 1400px) {
          .wide-modal {
            max-width: 92vw !important;
            width: 92vw !important;
          }
        }
        @media (max-width: 576px) {
          .wide-modal {
            max-width: 100vw !important;
            width: 100vw !important;
            margin: 0 !important;
          }
          .rounded-modal {
            max-height: calc(100dvh - 40px) !important;
            margin: 20px 10px !important;
          }
          .rounded-modal .modal-body {
            -webkit-overflow-scrolling: touch;
          }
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
