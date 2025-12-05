import { useState, useEffect, useRef } from "react";
import {
  Row,
  Col,
  Card,
  CardBody,
  CardHeader,
  Button,
  OverlayTrigger,
  Tooltip,
} from "react-bootstrap";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams, useNavigate } from "react-router-dom";
import { getDashboardStats, getColumns } from "@/services/api";
import IconifyIcon from "@/components/wrapper/IconifyIcon";
import DashboardColumnsDropdown from "./components/DashboardColumnsDropdown";
import { formatNumber, formatNumberAbbreviated } from "@/utils/numberFormat";
import { getColumnTitle } from "@/utils/columnTranslation";
import useGlobalTimeFilter from "@/hooks/useGlobalTimeFilter";

import NewStatCard from "./components/NewStatCard"; // Путь к вашему новому компоненту
import ObjectionsTreeMap from "./components/ObjectionsTreeMap";

// Импортируйте иконки, которые вам нужны
// Убедитесь, что пути 'src/assets/icons/...' верные
import starIcon from "../../../assets/icons/star_score.svg";
import handshakeIcon from "../../../assets/icons/close_deal.svg";
import presentationIcon from "../../../assets/icons/presentation.svg"; // Пример
import discoveryIcon from "../../../assets/icons/maximize_arrow.svg"; // Пример
import openingIcon from "../../../assets/icons/open_arrow.svg"; // Пример
import objectionIcon from "../../../assets/icons/complains.svg"; // Пример
import './responsive.css'; // Mobile responsive styles

const DashboardPage = () => {
  const { t, i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const columnsButtonRef = useRef(null);
  const { timeFilter, dateRange, clearTimeFilter } = useGlobalTimeFilter();
  const [stats, setStats] = useState(null);
  const [columns, setColumns] = useState([]);
  const [selectedColumns, setSelectedColumns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showColumnsDropdown, setShowColumnsDropdown] = useState(false);
  const scale = 0.5;

  // Number metrics state: which metric to show (min, max, avg, std)
  // Load from localStorage on mount
  const [numberMetrics, setNumberMetrics] = useState(() => {
    try {
      const saved = localStorage.getItem("dashboard_metrics");
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const [dropdown, setDropdown] = useState({
    columnName: null,
    anchorEl: null,
    position: null, // Позиция вычисляется и хранится здесь
  });

  // Вспомогательная переменная (если нужна)
  const showMetricDropdown = dropdown.columnName;

  // 2. Ваша функция 'setShowMetricDropdown' теперь выглядит так:
  const setShowMetricDropdown = (columnName, anchorEl) => {
    // 1. Если ЗАКРЫВАЕМ модалку
    if (!anchorEl || !columnName) {
      setDropdown({ columnName: null, anchorEl: null, position: null });
      return;
    }

    // 2. Если ОТКРЫВАЕМ:
    // ❗️ Оборачиваем вычисление в requestAnimationFrame
    requestAnimationFrame(() => {
      // Получаем координаты иконки (теперь DOM 100% стабилен)
      const rect = anchorEl.getBoundingClientRect();

      const dropdownWidth = 212 * scale; // Width of dropdown
      const screenWidth = window.innerWidth;

      let left = rect.right;

      // Check if dropdown would go off screen
      if (left + dropdownWidth > screenWidth) {
        // Position from left to ensure it stays on screen
        left = screenWidth - dropdownWidth - 10; // 10px margin from right edge
      }

      // Считаем позицию для "position: fixed"
      const position = {
        top: rect.bottom + 2, // 2px под иконкой
        left: left,
      };

      // 3. Устанавливаем ВСЕ данные АТОМАРНО
      setDropdown({
        columnName: columnName,
        anchorEl: anchorEl,
        position: position,
      });
    });
  };

  const [hoverState, setHoverState] = useState({
    colName: null,
    barIndex: null,
  });

  const metricButtonRefs = useRef({}); // Store refs for each metric button

  // Mobile detection state
  const [windowWidth, setWindowWidth] = useState(typeof window !== 'undefined' ? window.innerWidth : 1024);

  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const isMobile = windowWidth <= 576;

  // Read filters from URL
  const searchQuery = searchParams.get("search") || "";
  // timeFilter and dateRange now come from useGlobalTimeFilter hook above
  const columnsParam = searchParams.get("columns");

  useEffect(() => {
    fetchColumns();
  }, []);

  useEffect(() => {
    if (columns.length > 0) {
      // Read selected columns from URL or default to all
      if (columnsParam) {
        const selectedNames = columnsParam.split(",");
        setSelectedColumns(selectedNames);
      } else {
        // Select all by default
        setSelectedColumns(columns.map((c) => c.column_name));
      }
    }
  }, [columns, columnsParam]);

  useEffect(() => {
    if (selectedColumns.length > 0) {
      fetchStats();
    }
  }, [selectedColumns, timeFilter, dateRange]);

  // Initialize numberMetrics when stats are loaded
  useEffect(() => {
    if (stats?.number_columns) {
      const initialMetrics = {};
      stats.number_columns.forEach((col) => {
        // Only set default if not already in saved metrics
        if (!numberMetrics[col.column_name]) {
          initialMetrics[col.column_name] = "min"; // Default to 'min'
        }
      });
      if (Object.keys(initialMetrics).length > 0) {
        const newMetrics = { ...numberMetrics, ...initialMetrics };
        setNumberMetrics(newMetrics);

        // Save to localStorage
        try {
          localStorage.setItem("dashboard_metrics", JSON.stringify(newMetrics));
        } catch (error) {
          console.error("Failed to save metrics to localStorage:", error);
        }
      }
    }
  }, [stats]);

  // Close metric dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (showMetricDropdown) {
        const clickedButton = metricButtonRefs.current[showMetricDropdown];
        const dropdown = document.getElementById(
          `metric-dropdown-${showMetricDropdown}`
        );

        if (
          clickedButton &&
          !clickedButton.contains(event.target) &&
          dropdown &&
          !dropdown.contains(event.target)
        ) {
          setShowMetricDropdown(null);
        }
      }
    };

    if (showMetricDropdown) {
      document.addEventListener("mousedown", handleClickOutside);
      return () =>
        document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [showMetricDropdown]);

  const fetchColumns = async () => {
    try {
      const data = await getColumns();
      setColumns(data.filter((c) => c.is_active));
    } catch (error) {
      console.error("Error fetching columns:", error);
    }
  };

  const fetchStats = async () => {
    setLoading(true);
    try {
      let start, end;

      // Use date range from hook if custom
      if (timeFilter === "custom" && dateRange) {
        start = parseInt(dateRange.startDate);
        end = parseInt(dateRange.endDate);
      } else if (timeFilter !== "all_time") {
        // For quick filters, calculate date range
        const calculatedRange = getDateRangeFromFilter(timeFilter);
        if (calculatedRange) {
          start = Math.floor(calculatedRange.start.getTime() / 1000);
          end = Math.floor(calculatedRange.end.getTime() / 1000);
        }
      }

      console.log("📊 Fetching dashboard stats with:", {
        start,
        end,
        timeFilter,
      });
      const data = await getDashboardStats(start, end);
      console.log("📊 Dashboard stats received:", data);
      setStats(data);
    } catch (error) {
      console.error("❌ Error fetching dashboard stats:", error);
    } finally {
      setLoading(false);
    }
  };

  // Helper function to get date range from time filter
  const getDateRangeFromFilter = (filterKey) => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    switch (filterKey) {
      case "today":
        return { start: today, end: now };
      case "yesterday":
        const yesterday = new Date(today);
        yesterday.setDate(yesterday.getDate() - 1);
        const yesterdayEnd = new Date(today);
        return { start: yesterday, end: yesterdayEnd };
      case "this_week":
        const weekStart = new Date(now);
        weekStart.setDate(weekStart.getDate() - 7);
        return { start: weekStart, end: now };
      case "last_week":
        const lastWeekEnd = new Date(now);
        lastWeekEnd.setDate(lastWeekEnd.getDate() - 7);
        const lastWeekStart = new Date(lastWeekEnd);
        lastWeekStart.setDate(lastWeekStart.getDate() - 7);
        return { start: lastWeekStart, end: lastWeekEnd };
      case "this_month":
        const monthStart = new Date(now);
        monthStart.setDate(monthStart.getDate() - 30);
        return { start: monthStart, end: now };
      case "last_month":
        const lastMonthEnd = new Date(now);
        lastMonthEnd.setDate(lastMonthEnd.getDate() - 30);
        const lastMonthStart = new Date(lastMonthEnd);
        lastMonthStart.setDate(lastMonthStart.getDate() - 30);
        return { start: lastMonthStart, end: lastMonthEnd };
      case "this_year":
        const yearStart = new Date(now);
        yearStart.setDate(yearStart.getDate() - 365);
        return { start: yearStart, end: now };
      case "all_time":
      default:
        return null;
    }
  };

  // Handle columns filter apply
  const handleApplyColumnsFilter = (selectedColumnsObj) => {
    // Convert selected columns object to comma-separated string
    const selectedColumnNames = Object.keys(selectedColumnsObj).filter(
      (key) => selectedColumnsObj[key]
    );

    // Update URL params
    const newParams = new URLSearchParams(searchParams);
    if (selectedColumnNames.length === 0) {
      newParams.delete("columns");
    } else {
      newParams.set("columns", selectedColumnNames.join(","));
    }
    setSearchParams(newParams);
  };

  // Get initial column selection from URL for dropdown
  const getInitialColumnSelection = () => {
    const columnsParam = searchParams.get("columns");
    if (!columnsParam) {
      // Default: all columns selected
      const allSelected = {};
      columns.forEach((col) => {
        allSelected[col.column_name] = true;
      });
      return allSelected;
    }

    // Parse from URL
    const selectedNames = columnsParam.split(",");
    const selection = {};
    columns.forEach((col) => {
      selection[col.column_name] = selectedNames.includes(col.column_name);
    });
    return selection;
  };

  // Count selected columns for button label
  const selectedColumnsCount = columnsParam
    ? columnsParam.split(",").length
    : columns.length;

  // Filter stats based on search
  const filteredStats = stats
    ? {
      ...stats,
      number_columns: stats.number_columns?.filter(
        (col) =>
          getColumnTitle(col, t, i18n.language)
            .toLowerCase()
            .includes(searchQuery.toLowerCase()) &&
          selectedColumns.includes(col.column_name)
      ),
      boolean_columns: stats.boolean_columns?.filter(
        (col) =>
          getColumnTitle(col, t, i18n.language)
            .toLowerCase()
            .includes(searchQuery.toLowerCase()) &&
          selectedColumns.includes(col.column_name)
      ),
      list_columns: stats.list_columns?.filter(
        (col) =>
          getColumnTitle(col, t, i18n.language)
            .toLowerCase()
            .includes(searchQuery.toLowerCase()) &&
          selectedColumns.includes(col.column_name)
      ),
      text_columns: stats.text_columns?.filter(
        (col) =>
          getColumnTitle(col, t, i18n.language)
            .toLowerCase()
            .includes(searchQuery.toLowerCase()) &&
          selectedColumns.includes(col.column_name)
      ),
    }
    : null;

  const exportToCSV = () => {
    if (!stats) return;

    const rows = [];

    // Header
    rows.push(["Column", "Type", "Metric", "Value", "Trend"].join(","));

    // Number columns (export selected metric only)
    stats.number_columns?.forEach((col) => {
      if (selectedColumns.includes(col.column_name)) {
        const currentMetric = numberMetrics[col.column_name] || "min";
        const metricData = getMetricData(col, currentMetric);
        rows.push(
          [
            getColumnTitle(col, t, i18n.language),
            "Number",
            metricData.label,
            metricData.value,
            metricData.trend || "-",
          ].join(",")
        );
      }
    });

    // Boolean columns
    stats.boolean_columns?.forEach((col) => {
      if (selectedColumns.includes(col.column_name)) {
        rows.push(
          [
            getColumnTitle(col, t, i18n.language),
            "Boolean",
            "Yes %",
            col.yes_percentage,
            col.yes_trend || "-",
          ].join(",")
        );
        rows.push(
          [
            getColumnTitle(col, t, i18n.language),
            "Boolean",
            "No %",
            col.no_percentage,
            col.no_trend || "-",
          ].join(",")
        );
      }
    });

    // List columns
    stats.list_columns?.forEach((col) => {
      if (selectedColumns.includes(col.column_name)) {
        col.options.forEach((opt) => {
          rows.push(
            [
              getColumnTitle(col, t, i18n.language),
              "List",
              opt.label,
              `${opt.percentage}%`,
              opt.trend || "-",
            ].join(",")
          );
        });
      }
    });

    // Text columns
    stats.text_columns?.forEach((col) => {
      if (selectedColumns.includes(col.column_name)) {
        col.options.forEach((opt) => {
          rows.push(
            [
              getColumnTitle(col, t, i18n.language),
              "Text",
              opt.label,
              `${opt.count} (${opt.percentage}%)`,
              opt.trend || "-",
            ].join(",")
          );
        });
      }
    });

    const csv = rows.join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dashboard_stats_${Date.now()}.csv`;
    a.click();
  };

  // Handle reset filters
  const handleResetFilters = () => {
    // Clear global time filter from localStorage FIRST
    localStorage.removeItem("xanavi_global_time_filter");
    localStorage.removeItem("xanavi_global_date_range");

    // Clear all URL parameters
    setSearchParams({});
  };

  const renderTrendBadge = (value) => {
    // If no trend data (null or undefined), don't show badge
    if (value === null || value === undefined) {
      return null;
    }

    const trendValue = value;
    const isPositive = trendValue > 0;
    const isNegative = trendValue < 0;

    let bgColor, icon;
    if (isPositive) {
      bgColor = "#00AA56"; // Green
      icon = "mdi:trending-up";
    } else if (isNegative) {
      bgColor = "#FF4444"; // Red
      icon = "mdi:trending-down";
    } else {
      bgColor = "#FFA500"; // Orange/Yellow
      icon = "mdi:minus";
    }

    return (
      <span
        style={{
          borderRadius: "25px",
          opacity: 0.8,
          background: bgColor,
          padding: "4px 10px",
          fontSize: "var(--font-size-xs)",
          fontWeight: "var(--font-weight-medium)",
          color: "white",
          display: "flex",
          alignItems: "center",
          gap: "4px",
        }}
      >
        <IconifyIcon icon={icon} width={12} />{" "}
        {isNegative ? Math.abs(trendValue) : trendValue}%
      </span>
    );
  };

  // Get metric data for a column
  const getMetricData = (col, metricType) => {
    const metricMap = {
      min: {
        value: col.min,
        trend: col.trends?.min,
        label: t("dashboard.minimum"),
      },
      max: {
        value: col.max,
        trend: col.trends?.max,
        label: t("dashboard.maximum"),
      },
      avg: {
        value: col.avg,
        trend: col.trends?.avg,
        label: t("dashboard.average"),
      },
      std: {
        value: col.std,
        trend: col.trends?.std,
        label: t("dashboard.standart"),
      },
    };
    return metricMap[metricType] || metricMap["min"];
  };

  // Handle metric change
  const handleMetricChange = (columnName, metricType) => {
    const newMetrics = { ...numberMetrics, [columnName]: metricType };
    setNumberMetrics(newMetrics);

    // Save to localStorage
    try {
      localStorage.setItem("dashboard_metrics", JSON.stringify(newMetrics));
    } catch (error) {
      console.error("Failed to save metrics to localStorage:", error);
    }

    setShowMetricDropdown(null);
  };

  // Get dropdown position
  const getMetricDropdownPosition = (columnName) => {
    const anchorEl = metricButtonRefs.current[columnName];
    if (!anchorEl) return { top: 0, left: 0 };
    const rect = anchorEl.getBoundingClientRect();
    return {
      top: rect.bottom + 8,
      left: rect.left - 100, // Offset to align better
    };
  };

  const columnIcons = {
    total_score: starIcon,
    closing_score: handshakeIcon,
    presentation_score: presentationIcon,
    discovery_score: discoveryIcon,
    opening_score: openingIcon,
    objection_score: objectionIcon,
  };

  const specialScoreColumns = [
    "opening_score",
    "discovery_score",
    "presentation_score",
    "objection_score",
    "closing_score",
    "total_score",
  ];

  const renderNumberColumn = (col) => {
    console.log("📊 Rendering number column:", {
      name: col.column_name,
      icon: col.icon,
      hasIcon: !!col.icon,
    });

    const qualityColumnsMaxScores = {
      opening_score: 10,
      discovery_score: 25,
      presentation_score: 30,
      objection_score: 20,
      closing_score: 15,
      total_score: 100,
    };

    const isDropdownOpen = showMetricDropdown === col.column_name;

    // --- Логика для "Общий балл" (total_score) ---
    if (col.column_name === "total_score") {
      // ... (ваша логика расчета totalValue) ...
      const qualityColumns = [
        "opening_score",
        "discovery_score",
        "presentation_score",
        "objection_score",
        "closing_score",
      ];
      const qualityScores = {};

      filteredStats?.number_columns?.forEach((c) => {
        if (qualityColumns.includes(c.column_name)) {
          qualityScores[c.column_name] = c;
        }
      });

      const currentMetric = numberMetrics[col.column_name] || "avg";
      let totalValue = 0;

      qualityColumns.forEach((colName) => {
        if (qualityScores[colName]) {
          const value = qualityScores[colName][currentMetric];
          totalValue += value || 0;
        }
      });

      const metricData = getMetricData(col, currentMetric);

      return (
        // ❗️ ИЗМЕНЕНИЕ: Убрана Col, добавлен key
        <NewStatCard
          key={col.column_name}
          cardType="total_score"
          title={getColumnTitle(col, t, i18n.language)}
          subtitle={metricData.label}
          value={totalValue.toFixed(1)}
          trend={metricData.trend}
          iconSrc={columnIcons[col.column_name]}
          iconName={col.icon}
          iconColor={col.color}
          onCornerIconClick={(e) =>
            setShowMetricDropdown(
              isDropdownOpen ? null : col.column_name,
              // Передаем сам DOM-элемент иконки
              isDropdownOpen ? null : e.currentTarget
            )
          }
        />
      );
    }

    // --- Логика для остальных карточек ---
    const maxScore = qualityColumnsMaxScores[col.column_name];
    const isQualityColumn = !!maxScore;

    const currentMetric = numberMetrics[col.column_name] || "min";
    const metricData = getMetricData(col, currentMetric);

    let mainValue;
    if (isQualityColumn) {
      let value = metricData.value;
      if (value !== null && value !== undefined && value !== "-") {
        mainValue = parseFloat(value).toFixed(0);
      } else {
        mainValue = "-";
      }
    } else {
      const numberFormat = col.number_format || "plain";
      if (numberFormat === "plain" && Math.abs(metricData.value) >= 1000) {
        mainValue = formatNumberAbbreviated(metricData.value);
      } else {
        mainValue = formatNumber(metricData.value, numberFormat);
      }
    }

    return (
      // ❗️ ИЗМЕНЕНИЕ: Убрана Col, добавлен key
      <NewStatCard
        key={col.column_name}
        cardType="default"
        title={getColumnTitle(col, t, i18n.language)}
        subtitle={metricData.label}
        value={mainValue}
        trend={metricData.trend}
        iconSrc={columnIcons[col.column_name]}
        iconName={col.icon}
        iconColor={col.color}
        onCornerIconClick={(e) =>
          setShowMetricDropdown(
            isDropdownOpen ? null : col.column_name,
            // Передаем сам DOM-элемент иконки
            isDropdownOpen ? null : e.currentTarget
          )
        }
      />
    );
  };

  // const renderNumberColumn = (col) => {
  //   const qualityColumnsMaxScores = {
  //     opening_score: 10,
  //     discovery_score: 25,
  //     presentation_score: 30,
  //     objection_score: 20,
  //     closing_score: 15,
  //     total_score: 100,
  //   };

  //   // Special handling for total_score - calculate from 5 quality blocks
  //   if (col.column_name === "total_score") {
  //     // Find the 5 quality score columns
  //     const qualityColumns = [
  //       "opening_score",
  //       "discovery_score",
  //       "presentation_score",
  //       "objection_score",
  //       "closing_score",
  //     ];
  //     const qualityScores = {};

  //     filteredStats?.number_columns?.forEach((c) => {
  //       if (qualityColumns.includes(c.column_name)) {
  //         qualityScores[c.column_name] = c;
  //       }
  //     });

  //     // Calculate total for current metric
  //     const currentMetric = numberMetrics[col.column_name] || "avg"; // Default to avg for total_score
  //     let totalValue = 0;

  //     qualityColumns.forEach((colName) => {
  //       if (qualityScores[colName]) {
  //         const value = qualityScores[colName][currentMetric];
  //         totalValue += value || 0;
  //       }
  //     });

  //     // Format value
  //     const maxTotalScore = 100;
  //     const percentage = (totalValue / maxTotalScore) * 100;
  //     const formattedValue = `${percentage.toFixed(0)}% (${totalValue.toFixed(0)}/${maxTotalScore})`;
  //     const isDropdownOpen = showMetricDropdown === col.column_name;

  //     return (
  //       <Col
  //         lg={3}
  //         md={6}
  //         key={col.column_name}
  //         style={{ marginBottom: "16px" }}
  //       >
  //         <Card>
  //           <CardBody>
  //             {/* Header with title and metric selector */}
  //             <div
  //               style={{
  //                 display: "flex",
  //                 justifyContent: "space-between",
  //                 alignItems: "flex-start",
  //                 marginBottom: "16px",
  //               }}
  //             >
  //               <OverlayTrigger
  //                 placement="top"
  //                 overlay={
  //                   <Tooltip>
  //                     {col.description || getColumnTitle(col, t)}
  //                   </Tooltip>
  //                 }
  //               >
  //                 <h6
  //                   style={{
  //                     fontSize: "var(--font-size-base)",
  //                     fontWeight: "var(--font-weight-medium)",
  //                     margin: 0,
  //                     cursor: "help",
  //                     borderBottom: "1px dotted #999",
  //                   }}
  //                 >
  //                   {getColumnTitle(col, t)}
  //                 </h6>
  //               </OverlayTrigger>

  //               {/* Metric Selector Button */}
  //               <Button
  //                 ref={(el) => (metricButtonRefs.current[col.column_name] = el)}
  //                 variant="outline-secondary"
  //                 size="sm"
  //                 onClick={() =>
  //                   setShowMetricDropdown(
  //                     isDropdownOpen ? null : col.column_name
  //                   )
  //                 }
  //                 style={{
  //                   display: "flex",
  //                   alignItems: "center",
  //                   gap: "4px",
  //                   fontSize: "var(--font-size-xs)",
  //                   padding: "4px 8px",
  //                   marginLeft: "8px",
  //                 }}
  //               >
  //                 <IconifyIcon
  //                   icon={
  //                     isDropdownOpen ? "mdi:chevron-up" : "mdi:chevron-down"
  //                   }
  //                   width={14}
  //                   height={14}
  //                 />
  //               </Button>
  //             </div>

  //             {/* Metric label */}
  //             <div
  //               style={{
  //                 fontSize: "var(--font-size-xs)",
  //                 fontWeight: "600",
  //                 marginBottom: "8px",
  //                 opacity: 0.6,
  //               }}
  //             >
  //               {getMetricData(col, currentMetric).label} (Calculated)
  //             </div>

  //             {/* Value (no trend for calculated field) */}
  //             <div
  //               style={{
  //                 display: "flex",
  //                 alignItems: "flex-end",
  //                 justifyContent: "space-between",
  //               }}
  //             >
  //               <div
  //                 style={{
  //                   fontSize: "48px",
  //                   fontWeight: "700",
  //                   color: "var(--bs-body-color)",
  //                 }}
  //               >
  //                 {formattedValue}
  //               </div>
  //             </div>
  //           </CardBody>
  //         </Card>
  //       </Col>
  //     );
  //   }

  //   const maxScore = qualityColumnsMaxScores[col.column_name];
  //   const isQualityColumn = !!maxScore;

  //   // Regular number column rendering
  //   const currentMetric = numberMetrics[col.column_name] || "min";
  //   const metricData = getMetricData(col, currentMetric);
  //   const isDropdownOpen = showMetricDropdown === col.column_name;

  //   let formattedValue;
  //   if (isQualityColumn) {
  //     let value = metricData.value;
  //     if (value !== null && value !== undefined && value !== "-") {
  //       const percentage = (parseFloat(value) / maxScore) * 100;
  //       formattedValue = `${percentage.toFixed(0)}% (${parseFloat(value).toFixed(0)}/${maxScore})`;
  //     } else {
  //       formattedValue = "-";
  //     }
  //   } else {
  //     // Format value using column's number_format (default to abbreviated for large numbers)
  //     const numberFormat = col.number_format || "plain";
  //     if (numberFormat === "plain" && Math.abs(metricData.value) >= 1000) {
  //       // Use abbreviated format for large plain numbers
  //       formattedValue = formatNumberAbbreviated(metricData.value);
  //     } else {
  //       formattedValue = formatNumber(metricData.value, numberFormat);
  //     }
  //   }

  //   return (
  //     <Col lg={3} md={6} key={col.column_name} style={{ marginBottom: "16px" }}>
  //       <Card>
  //         <CardBody>
  //           {/* Header with title and metric selector */}
  //           <div
  //             style={{
  //               display: "flex",
  //               justifyContent: "space-between",
  //               alignItems: "flex-start",
  //               marginBottom: "16px",
  //             }}
  //           >
  //             <OverlayTrigger
  //               placement="top"
  //               overlay={
  //                 <Tooltip>{col.description || getColumnTitle(col, t)}</Tooltip>
  //               }
  //             >
  //               <h6
  //                 style={{
  //                   fontSize: "var(--font-size-base)",
  //                   fontWeight: "var(--font-weight-medium)",
  //                   margin: 0,
  //                   cursor: "help",
  //                   borderBottom: "1px dotted #999",
  //                 }}
  //               >
  //                 {getColumnTitle(col, t)}
  //               </h6>
  //             </OverlayTrigger>

  //             {/* Metric Selector Button */}
  //             <Button
  //               ref={(el) => (metricButtonRefs.current[col.column_name] = el)}
  //               variant="outline-secondary"
  //               size="sm"
  //               onClick={() =>
  //                 setShowMetricDropdown(isDropdownOpen ? null : col.column_name)
  //               }
  //               style={{
  //                 display: "flex",
  //                 alignItems: "center",
  //                 gap: "4px",
  //                 fontSize: "var(--font-size-xs)",
  //                 padding: "4px 8px",
  //                 marginLeft: "8px",
  //               }}
  //             >
  //               <IconifyIcon
  //                 icon={isDropdownOpen ? "mdi:chevron-up" : "mdi:chevron-down"}
  //                 width={14}
  //                 height={14}
  //               />
  //             </Button>
  //           </div>

  //           {/* Metric label */}
  //           <div
  //             style={{
  //               fontSize: "var(--font-size-xs)",
  //               fontWeight: "600",
  //               marginBottom: "8px",
  //               opacity: 0.6,
  //             }}
  //           >
  //             {metricData.label}
  //           </div>

  //           {/* Value and trend */}
  //           <div
  //             style={{
  //               display: "flex",
  //               alignItems: "flex-end",
  //               justifyContent: "space-between",
  //             }}
  //           >
  //             <div
  //               style={{
  //                 fontSize: "48px",
  //                 fontWeight: "700",
  //                 color: "var(--bs-body-color)",
  //               }}
  //             >
  //               {formattedValue}
  //             </div>
  //             <div style={{ marginBottom: "8px" }}>
  //               {renderTrendBadge(metricData.trend)}
  //             </div>
  //           </div>
  //         </CardBody>
  //       </Card>
  //     </Col>
  //   );
  // };

  // const renderBooleanColumn = (col) => {
  //   const yesVal = col.yes_percentage;
  //   const noVal = col.no_percentage;

  //   // Handler to navigate to calls page with column filter
  //   const handleBooleanClick = (value) => {
  //     const columnFilters = {
  //       [col.column_name]: value, // Value should be string, not array
  //     };
  //     navigate(
  //       `/calls?column_filters=${encodeURIComponent(JSON.stringify(columnFilters))}`
  //     );
  //   };

  //   return (
  //     <Col lg={4} md={6} key={col.column_name} style={{ marginBottom: "16px" }}>
  //       <Card>
  //         <CardBody>
  //           <OverlayTrigger
  //             placement="top"
  //             overlay={
  //               <Tooltip>{col.description || getColumnTitle(col, t)}</Tooltip>
  //             }
  //           >
  //             <h6
  //               style={{
  //                 fontSize: "var(--font-size-base)",
  //                 fontWeight: "var(--font-weight-medium)",
  //                 marginBottom: "12px",
  //                 cursor: "help",
  //                 borderBottom: "1px dotted #999",
  //                 display: "inline-block",
  //               }}
  //             >
  //               {getColumnTitle(col, t)}
  //             </h6>
  //           </OverlayTrigger>

  //           {/* Progress bar */}
  //           <div
  //             style={{
  //               display: "flex",
  //               height: "40px",
  //               borderRadius: "8px",
  //               overflow: "hidden",
  //               marginBottom: "12px",
  //             }}
  //           >
  //             <div
  //               onClick={() => handleBooleanClick("Да")}
  //               style={{
  //                 width: `${yesVal}%`,
  //                 background: "#28a745",
  //                 display: "flex",
  //                 alignItems: "center",
  //                 justifyContent: "center",
  //                 color: "white",
  //                 fontSize: "var(--font-size-base)",
  //                 fontWeight: "var(--font-weight-medium)",
  //                 cursor: "pointer",
  //                 transition: "opacity 0.2s",
  //               }}
  //               onMouseEnter={(e) => (e.currentTarget.style.opacity = "0.8")}
  //               onMouseLeave={(e) => (e.currentTarget.style.opacity = "1")}
  //             >
  //               {yesVal > 10 && `${yesVal}%`}
  //             </div>
  //             <div
  //               onClick={() => handleBooleanClick("Нет")}
  //               style={{
  //                 width: `${noVal}%`,
  //                 background: "#fd7e14",
  //                 display: "flex",
  //                 alignItems: "center",
  //                 justifyContent: "center",
  //                 color: "white",
  //                 fontSize: "var(--font-size-base)",
  //                 fontWeight: "var(--font-weight-medium)",
  //                 cursor: "pointer",
  //                 transition: "opacity 0.2s",
  //               }}
  //               onMouseEnter={(e) => (e.currentTarget.style.opacity = "0.8")}
  //               onMouseLeave={(e) => (e.currentTarget.style.opacity = "1")}
  //             >
  //               {noVal > 10 && `${noVal}%`}
  //             </div>
  //           </div>

  //           {/* Legend */}
  //           <div
  //             style={{
  //               display: "flex",
  //               justifyContent: "space-between",
  //               fontSize: "var(--font-size-sm)",
  //             }}
  //           >
  //             <div
  //               onClick={() => handleBooleanClick("Да")}
  //               style={{
  //                 display: "flex",
  //                 alignItems: "center",
  //                 gap: "4px",
  //                 cursor: "pointer",
  //               }}
  //             >
  //               <div
  //                 style={{
  //                   width: "12px",
  //                   height: "12px",
  //                   background: "#28a745",
  //                   borderRadius: "2px",
  //                 }}
  //               />
  //               <span>{yesVal}%</span>
  //               {col.yes_trend !== null && renderTrendBadge(col.yes_trend)}
  //             </div>
  //             <div
  //               onClick={() => handleBooleanClick("Нет")}
  //               style={{
  //                 display: "flex",
  //                 alignItems: "center",
  //                 gap: "4px",
  //                 cursor: "pointer",
  //               }}
  //             >
  //               <div
  //                 style={{
  //                   width: "12px",
  //                   height: "12px",
  //                   background: "#fd7e14",
  //                   borderRadius: "2px",
  //                 }}
  //               />
  //               <span>{noVal}%</span>
  //               {col.no_trend !== null && renderTrendBadge(col.no_trend)}
  //             </div>
  //           </div>
  //         </CardBody>
  //       </Card>
  //     </Col>
  //   );
  // };

  // --- НАЧАЛО ОБНОВЛЕННОЙ ФУНКЦИИ ---

  // --- НАЧАЛО ОБНОВЛЕННОЙ ФУНКЦИИ (v3) ---

  // --- НАЧАЛО ФУНКЦИИ С ВАШИМИ СТИЛЯМИ ---

  const renderBooleanColumn = (col) => {
    // ❗️ 1. Коэффициент масштабирования
    const scale = 0.5; // 0.5 = 50% размера

    const yesVal = col.yes_percentage;
    const noVal = col.no_percentage;
    const isDropdownOpen = showMetricDropdown === col.column_name; // Handler to navigate to calls page with column filter

    const handleBooleanClick = (value) => {
      const columnFilters = {
        [col.column_name]: value,
      };
      navigate(
        `/calls?column_filters=${encodeURIComponent(JSON.stringify(columnFilters))}`
      );
    }; // Вспомогательная функция для рендеринга тренда

    const renderTrend = (value, trend, color, arrowFill) => {
      // Логика цвета
      let dynamicArrowFill;
      if (trend <= 0) {
        dynamicArrowFill = "#FB4040"; // Красный
      } else if (trend > 0 && trend <= 50) {
        dynamicArrowFill = "#FF834B"; // Оранжевый
      } else {
        // trend > 50
        dynamicArrowFill = "#16EE9D"; // Зеленый
      }

      const containerStyle = {
        display: "inline-flex",
        alignItems: "center",
        gap: `${6 * scale}px`, // 6px
      };
      const textStyle = {
        color: color,
        fontFamily: "var(--font-family-base)",
        fontSize: `${20 * scale}px`, // 20px
        fontStyle: "normal",
        fontWeight: "400",
        lineHeight: `${30 * scale}px`, // 30px
        whiteSpace: "nowrap",
      };
      const arrowStyle = {
        width: `${8 * scale}px`, // 8px
        height: `${15 * scale}px`, // 15px
        transform: trend >= 0 ? "rotate(0deg)" : "rotate(180deg)",
        flexShrink: 0,
      };
      const trendTextStyle = {
        color: dynamicArrowFill,
        fontFamily: "var(--font-family-base)",
        fontSize: `${20 * scale}px`, // 20px
        fontStyle: "normal",
        fontWeight: "400",
        lineHeight: `${30 * scale}px`, // 30px
        whiteSpace: "nowrap",
      };
      const trendValue = Math.abs(trend);

      return (
        <div style={containerStyle}>
          <span style={textStyle}>
            {value.toLocaleString("ru-RU", { maximumFractionDigits: 1 })}%
          </span>
          {trend !== null && trend !== undefined && (
            <>
              <div
                style={{
                  width: `${2 * scale}px`, // 2px
                  height: `${18 * scale}px`, // 18px
                  background: "#787B84",
                }}
              ></div>
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width={8 * scale} // 8
                height={15 * scale} // 15
                viewBox="0 0 8 15"
                fill="none"
                style={arrowStyle}
              >
                <path
                  d="M0.146447 4.03516C-0.0488155 3.83989 -0.0488155 3.52339 0.146447 3.32812L3.32809 0.146484C3.52335 -0.0487776 3.83986 -0.0487776 4.03512 0.146484L7.21676 3.32812C7.41202 3.52339 7.41202 3.83989 7.21676 4.03516C7.0215 4.23042 6.70499 4.23042 6.50973 4.03516L4.1816 1.70703L4.1816 14.5H3.1816L3.1816 1.70703L0.853478 4.03516C0.658216 4.23042 0.341709 4.23042 0.146447 4.03516Z"
                  fill={dynamicArrowFill}
                />
              </svg>

              <span style={trendTextStyle}>
                {trendValue.toLocaleString("ru-RU", {
                  maximumFractionDigits: 1,
                })}
                %
              </span>
            </>
          )}
        </div>
      );
    }; // Стили иконки в углу

    const cornerIconStyle = {
      width: `${61 * scale}px`, // 61px
      height: `${61 * scale}px`, // 61px
      flexShrink: 0,
      borderRadius: "50%",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      background: "rgba(0, 0, 0, 0.81)",
      color: "#3D4559",
      position: "absolute",
      top: `${15 * scale}px`, // 15px
      right: `${15 * scale}px`, // 15px
      cursor: "pointer",
      zIndex: 10,
    };

    return (
      <div
        key={col.column_name}
        style={{
          position: "relative",
          marginBottom: `${16 * scale}px`, // 16px
        }}
      >
        {/* == КАРТОЧКА == */}
        <div
          style={{
            fontFamily: "var(--font-family-base)",
            borderRadius: `${50 * scale}px`, // 50px
            background:
              "linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)", // ❗️ -1px 1px 2px 0 ... 0 4px 40px 0
            boxShadow: `-${1 * scale}px ${1 * scale}px ${2 * scale}px 0 #283044 inset, 0 ${4 * scale}px ${40 * scale}px 0 rgba(0, 0, 0, 0.25)`,
            backdropFilter: `blur(${7.5 * scale}px)`, // 7.5px
            padding: `${30 * scale}px`, // 30px
            position: "relative",
            overflow: "hidden",
            width: `${680.136 * scale}px`, // 680.136px
            height: `${303.999 * scale}px`, // 303.999px
            boxSizing: "border-box",
          }}
        >
          {/* Иконка в правом углу */}
          <div
            style={cornerIconStyle}
            onClick={(e) =>
              setShowMetricDropdown(
                isDropdownOpen ? null : col.column_name,
                isDropdownOpen ? null : e.currentTarget
              )
            }
          >
            <svg
              width={`${30 * scale}px`} // 30px
              height={`${30 * scale}px`} // 30px
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              style={{ color: "inherit" }}
            >
              <path
                d="M6 18L18 6M18 6V17M18 6H7"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          {/* == 1. ВЕРХНИЙ РЯД: Заголовок + Главный процент == */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              marginBottom: `${40 * scale}px`, // 40px
            }}
          >
            {/* Иконка + Заголовок */}
            <div style={{ display: "flex", alignItems: "center" }}>
              <div
                style={{
                  width: `${21 * scale}px`, // 21px
                  height: `${13 * scale}px`, // 13px
                  flexShrink: 0,
                  marginRight: `${10 * scale}px`, // 10px
                  background: "#00BCF9",
                }}
              ></div>
              <OverlayTrigger
                placement="top"
                overlay={
                  <Tooltip>
                    {col.description || getColumnTitle(col, t, i18n.language)}
                  </Tooltip>
                }
              >
                <h6
                  style={{
                    width: `${200 * scale}px`, // 200px
                    color: "#FFF",
                    fontFamily: "var(--font-family-base)",
                    fontSize: `${25 * scale}px`, // 25px
                    fontStyle: "normal",
                    fontWeight: "300",
                    lineHeight: `${30 * scale}px`, // 30px
                    margin: 0,
                    cursor: "help",
                  }}
                >
                  {getColumnTitle(col, t, i18n.language)}
                </h6>
              </OverlayTrigger>
            </div>
            {/* "большой текст с %" (Контейнер) */}
            <div
              style={{
                flexShrink: 0,
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-end",
                marginRight: `${50 * scale}px`, // 50px
              }}
            >
              {/* "78,3" (Число) */}
              <span
                style={{
                  color: "#FFF",
                  fontFamily: "var(--font-family-base)",
                  fontSize: `${40 * scale}px`, // 40px
                  fontStyle: "normal",
                  fontWeight: "300",
                  lineHeight: "1.1",
                  whiteSpace: "nowrap",
                }}
              >
                {yesVal.toLocaleString("ru-RU", { maximumFractionDigits: 1 }) +
                  "%"}
              </span>
            </div>
          </div>{" "}
          {/* Конец Верхнего Ряда */}
          {/* Контейнер для центрирования */}
          <div style={{ display: "flex", justifyContent: "center" }}>
            <div style={{ width: `${557 * scale}px`, position: "relative" }}>
              {/* 557px */}
              {/* == 2. СРЕДНИЙ РЯД: Статистика "Да" и "Нет" с трендами == */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-end",
                  marginBottom: `${10 * scale}px`, // 10px
                }}
              >
                {/* "проценты над графиком" (Да) */}
                <div
                  onClick={() => handleBooleanClick("Да")}
                  style={{ cursor: "pointer" }}
                >
                  {renderTrend(yesVal, col.yes_trend, "#BEFF1D", "#BEFF1D")}
                </div>
                {/* "проценты над графиком" (Нет) */}
                <div
                  onClick={() => handleBooleanClick("Нет")}
                  style={{ cursor: "pointer" }}
                >
                  {renderTrend(noVal, col.no_trend, "#00BCF9", "#00BCF9")}
                </div>
              </div>
              {/* == 3. НИЖНИЙ РЯД: Прогресс-бар и подписи == */}
              <div style={{ position: "relative" }}>
                {/* == "график 'да'" == */}
                <div
                  onClick={() => handleBooleanClick("Да")}
                  style={{
                    display: "flex",
                    width: "100%",
                    height: `${84 * scale}px`,
                    alignItems: "center",
                    flexShrink: 0,
                    borderRadius: `${50 * scale}px`,
                    background: "#BEFF1D",
                    position: "relative",
                    overflow: "hidden", // оставляем, чтобы сохранить скругления
                    cursor: "pointer",
                  }}
                >
                  <span
                    style={{
                      color: "#0F1119",
                      fontFamily: "var(--font-family-base)",
                      fontSize: `${16 * scale}px`,
                      fontWeight: 400,
                      lineHeight: `${30 * scale}px`,
                      marginLeft: `${34 * scale}px`,
                      zIndex: 2,
                    }}
                  >
                    Да
                  </span>

                  {/* == "график 'нет'" == */}
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      handleBooleanClick("Нет");
                    }}
                    style={{
                      display: "flex",
                      width: `${noVal}%`,
                      height: `${84 * scale}px`,
                      alignItems: "center",
                      justifyContent: "flex-start",
                      paddingLeft: `${18 * scale}px`,
                      boxSizing: "border-box",
                      // УБРАНО: borderLeft
                      background: "#00BCF9",
                      position: "absolute",
                      right: 0,
                      top: 0,
                      cursor: "pointer",
                    }}
                  >
                    <span
                      style={{
                        color: "#0F1119",
                        fontFamily: "var(--font-family-base)",
                        fontSize: `${16 * scale}px`,
                        fontWeight: 400,
                        lineHeight: `${30 * scale}px`,
                      }}
                    >
                      Нет
                    </span>
                  </div>
                </div>

                {/* Вертикальная палочка на границе "нет" */}
                {noVal > 0 && noVal < 100 && (
                  <div
                    style={{
                      position: "absolute",
                      left: `calc(100% - ${noVal}% - 1px)`, // центрируем 2px линию на границе
                      top: `${(84 - 95) * scale}px`, // старт у основания, выступает сверху
                      width: "1px",
                      height: `${95 * scale}px`, // фиксированная, без scale
                      background: "#FFF", // цвет палочки (можно поменять)
                      zIndex: 3,
                      pointerEvents: "none", // не блокирует клики
                    }}
                  />
                )}

                {/* проценты под графиком */}
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    marginTop: `${8 * scale}px`,
                  }}
                >
                  <span
                    style={{
                      height: `${22 * scale}px`,
                      color: "#787B84",
                      fontFamily: "var(--font-family-base)",
                      fontSize: `${15 * scale}px`,
                      fontWeight: 400,
                      lineHeight: `${30 * scale}px`,
                    }}
                  >
                    0%
                  </span>
                  <span
                    style={{
                      height: `${22 * scale}px`,
                      color: "#787B84",
                      fontFamily: "var(--font-family-base)",
                      fontSize: `${15 * scale}px`,
                      fontWeight: 400,
                      lineHeight: `${30 * scale}px`,
                      textAlign: "right",
                    }}
                  >
                    100%
                  </span>
                </div>
              </div>
            </div>{" "}
            {/* Конец 557px-контейнера */}
          </div>{" "}
          {/* Конец flex-center-контейнера */}
        </div>{" "}
        {/* Конец Карточки */}
      </div>
    );
  };

  const renderTextColumn = (col) => {
    // ❗️ 1. Коэффициент масштабирования
    const scale = 0.5; // 0.5 = 50% размера

    // Color palette for text column values
    const colors = [
      "#F98C4E",
      "#00BCF9",
      "#15C189",
      "#A8E41A",
      "#F04D5B",
      "#F9BB4E",
      "#0055F9",
      "#891189",
      "#A8331A",
      "#334D5B",
    ];

    // --- Convert backend data (col.options) to chart format ---
    const data = col.options
      ? col.options.map((opt, idx) => ({
        name: opt.label,
        value: opt.percentage,
        count: opt.count,
        color: colors[idx % colors.length],
      }))
      : [];

    // --- Стили (С МАСШТАБИРОВАНИЕМ) ---
    const labelStyle = {
      color: "#FFF",
      fontFamily: "var(--font-family-base)",
      fontSize: `${9 * scale}px`, // 9px
      fontStyle: "normal",
      fontWeight: "400",
      lineHeight: "normal",
      position: "absolute",
      transform: "translate(-50%, -50%)",
      whiteSpace: "nowrap",
      pointerEvents: "none",
    };

    // ❗️ Масштабируем константы для вычислений
    const R = 74 * scale; // 74
    const centerX = 92 * scale; // 92
    const centerY = 92 * scale; // 92

    const legendTextStyle = {
      color: "#FFF",
      fontFamily: "var(--font-family-base)",
      fontSize: `${20 * scale}px`, // 20px
      fontStyle: "normal",
      fontWeight: "400",
      lineHeight: `${30 * scale}px`, // 30px
    };

    const cornerIconStyle = {
      width: `${61 * scale}px`, // 61px
      height: `${61 * scale}px`, // 61px
      flexShrink: 0,
      borderRadius: "50%",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      background: "rgba(0, 0, 0, 0.81)",
      color: "#3D4559",
      position: "absolute",
      top: `${15 * scale}px`, // 15px
      right: `${15 * scale}px`, // 15px
      cursor: "pointer",
      zIndex: 10,
    };
    // --- Конец стилей ---

    // --- 1. Динамическая генерация ---

    const legendItems = data.reduce((acc, item) => {
      if (!acc.find((i) => i.name === item.name)) {
        acc.push({ name: item.name, color: item.color });
      }
      return acc;
    }, []);

    const itemsPerColumn = 5;
    const legendColumns = [];
    for (let i = 0; i < legendItems.length; i += itemsPerColumn) {
      legendColumns.push(legendItems.slice(i, i + itemsPerColumn));
    }

    const total = data.reduce((acc, item) => acc + item.value, 0);

    let currentPercentage = 0;
    const gradientSegments = [];
    const labelElements = [];

    if (total > 0) {
      data.forEach((item, index) => {
        const valuePercentage = (item.value / total) * 100;

        const startPercentage = currentPercentage;
        const endPercentage = currentPercentage + valuePercentage;
        gradientSegments.push(
          `${item.color} ${startPercentage}% ${endPercentage}%`
        );

        const midPercentage = startPercentage + valuePercentage / 2;
        const midPercentageAsDecimal = midPercentage / 100;

        const angleDeg = 90 - midPercentageAsDecimal * 360;
        const angleRad = angleDeg * (Math.PI / 180);

        // ❗️ Вычисления `left` и `top` теперь используют масштабированные centerX, centerY и R
        const left = centerX + R * Math.cos(angleRad);
        const top = centerY - R * Math.sin(angleRad);

        labelElements.push(
          <span
            key={index}
            style={{
              ...labelStyle,
              top: `${top}px`, // ❗️ Результат уже в масштабе
              left: `${left}px`, // ❗️ Результат уже в масштабе
            }}
          >
            {item.value.toLocaleString("ru-RU", {
              maximumFractionDigits: 1,
            })}
            %
          </span>
        );

        currentPercentage = endPercentage;
      });
    }

    const chartGradient = `conic-gradient(${gradientSegments.join(", ")})`;
    const isDropdownOpen = showMetricDropdown === col.column_name;

    // --- 2. JSX-разметка ---

    return (
      <div
        // key={col.column_name}
        style={{
          position: "relative",
          marginBottom: `${16 * scale}px`, // 16px
        }}
      >
        {/* == КАРТОЧКА == */}
        <div
          style={{
            fontFamily: "var(--font-family-base)",
            borderRadius: `${50 * scale}px`, // 50px
            background:
              "linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)",
            // ❗️ -1px 1px 2px 0 ... 0 4px 40px 0
            boxShadow: `-${1 * scale}px ${1 * scale}px ${2 * scale}px 0 #283044 inset, 0 ${4 * scale}px ${40 * scale}px 0 rgba(0, 0, 0, 0.25)`,
            backdropFilter: `blur(${7.5 * scale}px)`, // 7.5px
            padding: `${30 * scale}px`, // 30px
            position: "relative",
            overflow: "hidden",
            width: `${680.136 * scale}px`, // 680.136px
            height: `${303.999 * scale}px`, // 303.999px
            boxSizing: "border-box",
          }}
        >
          {/* Иконка в правом углу */}
          <div
            style={cornerIconStyle}
            onClick={(e) =>
              setShowMetricDropdown(
                isDropdownOpen ? null : col.column_name,
                isDropdownOpen ? null : e.currentTarget
              )
            }
          >
            <svg
              width={`${30 * scale}px`} // 30px
              height={`${30 * scale}px`} // 30px
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              style={{ color: "inherit" }}
            >
              <path
                d="M6 18L18 6M18 6V17M18 6H7"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>

          {/* == 1. ВЕРХНИЙ РЯД: Заголовок == */}
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              marginBottom: `${30 * scale}px`, // 30px
            }}
          >
            <h6
              style={{
                color: "#FFF",
                fontFamily: "var(--font-family-base)",
                fontSize: `${25 * scale}px`, // 25px
                fontStyle: "normal",
                fontWeight: "400",
                lineHeight: `${30 * scale}px`, // 30px
                margin: 0,
              }}
            >
              {getColumnTitle(col, t, i18n.language)}
            </h6>
          </div>

          {/* == 2. ОСНОВНОЙ КОНТЕНТ: Диаграмма + Легенда == */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              paddingLeft: `${20 * scale}px`, // 20px
              paddingRight: `${60 * scale}px`, // 60px
              justifyContent: "space-between",
              gap: `${60 * scale}px`, // 60px
              width: "100%",
            }}
          >
            {/* Левая часть: Динамическая Диаграмма */}
            <div
              style={{
                width: `${184 * scale}px`, // 184px
                height: `${184 * scale}px`, // 184px
                flexShrink: 0,
                borderRadius: "50%",
                background: chartGradient,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                position: "relative",
              }}
            >
              {/* Внутренний круг */}
              <div
                style={{
                  width: `${110.4 * scale}px`, // 110.4px
                  height: `${110.4 * scale}px`, // 110.4px
                  flexShrink: 0,
                  borderRadius: "50%",
                  background: "#1A1F2C",
                }}
              ></div>

              {/* Рендерим динамические метки */}
              {labelElements}
            </div>

            {/* Правая часть: Динамическая Легенда */}
            <div
              style={{
                // ❗️ width: `${136 * scale}px`, // Убрана фикс. ширина
                display: "flex",
                flexDirection: "row", // ❗️ Изменено на 'row'
                flexShrink: 0,
                gap: `${40 * scale}px`, // ❗️ Зазор МЕЖДУ колонками
              }}
            >
              {/* Итерируем массив КОЛОНОК */}
              {legendColumns.map((column, colIndex) => (
                <div
                  key={colIndex}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    // Зазор между элементами в колонке создается
                    // за счет lineHeight в legendTextStyle
                  }}
                >
                  {/* Итерируем массив ЭЛЕМЕНТОВ в колонке */}
                  {column.map((item) => (
                    <div
                      key={item.name}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: `${15 * scale}px`, // 15px
                      }}
                    >
                      {/* Кружок */}
                      <div
                        style={{
                          width: `${10 * scale}px`, // 10px
                          height: `${10 * scale}px`, // 10px
                          flexShrink: 0,
                          borderRadius: "50%",
                          backgroundColor: item.color,
                        }}
                      ></div>
                      {/* Текст */}
                      <span style={legendTextStyle}>{item.name}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  };

  // const renderListColumn = (col) => {
  //   // ❗️ 1. Коэффициент масштабирования
  //   const scale = 0.5; // 0.5 = 50% размера

  //   // Цвета из старого компонента renderListColumn
  //   const colors = [
  //     "#84cc16", // lime
  //     "#eab308", // yellow
  //     "#f59e0b", // amber
  //     "#ef4444", // red
  //     "#8b5cf6", // violet
  //     "#06b6d4", // cyan
  //     "#ec4899", // pink
  //     "#10b981", // emerald
  //     "#6366f1", // indigo
  //   ];

  //   // Иконки для заголовка (по мотивам скриншота)
  //   const titleIcons = {
  //     "Source Type": "📞", // Пример для "Source Type" - используется вместо "Источник"
  //     // ... другие заголовки
  //   };

  //   // Handler to navigate to calls page with column filter
  //   const handleListClick = (optionLabel) => {
  //     const columnFilters = {
  //       [col.column_name]: optionLabel,
  //     };
  //     navigate(
  //       `/calls?column_filters=${encodeURIComponent(JSON.stringify(columnFilters))}`
  //     );
  //   };

  //   // Стили иконки в углу (из renderBooleanColumn)
  //   const cornerIconStyle = {
  //     width: `${61 * scale}px`,
  //     height: `${61 * scale}px`,
  //     flexShrink: 0,
  //     borderRadius: "50%",
  //     display: "flex",
  //     alignItems: "center",
  //     justifyContent: "center",
  //     background: "rgba(0, 0, 0, 0.81)",
  //     color: "#3D4559", // Цвет иконки (стрелки)
  //     position: "absolute",
  //     top: `${15 * scale}px`,
  //     right: `${15 * scale}px`,
  //     cursor: "pointer",
  //     zIndex: 10,
  //   };

  //   // == ОСНОВНАЯ КАРТОЧКА ==
  //   // Стили из renderBooleanColumn
  //   const cardStyle = {
  //     fontFamily: "var(--font-family-base)",
  //     borderRadius: `${50 * scale}px`, // 50px
  //     background:
  //       "linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)",
  //     boxShadow: `-${1 * scale}px ${1 * scale}px ${2 * scale}px 0 #283044 inset, 0 ${4 * scale
  //       }px ${40 * scale}px 0 rgba(0, 0, 0, 0.25)`,
  //     backdropFilter: `blur(${7.5 * scale}px)`, // 7.5px
  //     padding: `${30 * scale}px`, // 30px
  //     position: "relative",
  //     overflow: "hidden",
  //     width: `${680.136 * scale}px`, // 680.136px
  //     height: `${303.999 * scale}px`, // 303.999px
  //     boxSizing: "border-box",
  //   };

  //   // == НОВЫЕ СТИЛИ ГРАФИКА (на основе скриншота и CSS) ==

  //   // 1. Общий контейнер для "колбаски" и иконок под ней
  //   const chartAreaStyle = {
  //     width: `${610.1 * scale}px`,
  //     height: `${93.867 * scale}px`,
  //     flexShrink: 0,
  //     display: "flex",
  //     flexDirection: "column",
  //     marginTop: `${50 * scale}px`,
  //     marginLeft: `${10 * scale}px`,
  //   };

  //   // 2. Контейнер-ряд для самих цветных сегментов ("колбаска")
  //   const segmentsRowStyle = {
  //     display: "flex",
  //     width: "100%", // Заполняет chartAreaStyle
  //     height: `${66 * scale}px`,
  //     borderRadius: `${20 * scale}px`, // ❗️ Возвращаем скругления на контейнер
  //     overflow: "hidden", // ❗️ Возвращаем overflow: hidden на контейнер
  //     background: "#161C2A", // ❗️ ЧЕРНЫЙ ФОН для "колбаски"
  //     // ❗️ УДАЛЕНО gap
  //   };

  //   // 3. Стиль отдельного цветного сегмента
  //   const segmentStyle = {
  //     // flex: 1, // ❗️ Ключевое свойство: делит ширину поровну
  //     height: "100%",
  //     display: "flex",
  //     alignItems: "center", // Центрирует текст по вертикали
  //     justifyContent: "center", // Центрирует текст по горизонтали
  //     cursor: "pointer",
  //     transition: "filter 0.2s ease",
  //     // ❗️ УДАЛЕНО borderRadius: `${20 * scale}px`,
  //     // 'background' будет применен инлайн
  //   };

  //   // 4. Стиль текста внутри сегмента
  //   const segmentTextStyle = {
  //     color: "#12151E",
  //     fontFamily: "var(--font-family-base)",
  //     fontSize: `${15 * scale}px`,
  //     fontStyle: "normal",
  //     fontWeight: 500,
  //     lineHeight: `${30 * scale}px`, // 30px
  //     userSelect: "none",
  //   };

  //   // 5. Контейнер-ряд для иконок/меток под графиком
  //   const iconsRowStyle = {
  //     display: "flex",
  //     width: "100%",
  //     flex: 1, // Занимает оставшуюся высоту в chartAreaStyle
  //     alignItems: "center", // Центрирует иконки по вертикали
  //     marginTop: `${10 * scale}px`, // Отступ между колбаской и иконками
  //     // ❗️ УДАЛЕНО gap
  //   };

  //   // 6. Обертка для отдельной иконки/метки (для выравнивания)
  //   const iconWrapperStyle = {
  //     // flex: 1, // ❗️ Ключевое свойство: совпадает с flex: 1 сегмента
  //     display: "flex",
  //     justifyContent: "center",
  //     alignItems: "center",
  //     color: "#787B84",
  //     fontFamily: "var(--font-family-base)",
  //     fontSize: `${12 * scale}px`,
  //     fontWeight: 400,
  //     textAlign: "center",
  //   };

  //   // =======================================================

  //   const isDropdownOpen = showMetricDropdown === col.column_name;
  //   const columnTitle = getColumnTitle(col, t, i18n.language);

  //   return (
  //     <div
  //       key={col.column_name}
  //       style={{
  //         position: "relative",
  //         marginBottom: `${16 * scale}px`,
  //       }}
  //     >
  //       {/* == КАРТОЧКА == */}
  //       <div style={cardStyle}>
  //         {/* Иконка в правом углу */}
  //         <div
  //           style={cornerIconStyle}
  //           onClick={(e) =>
  //             setShowMetricDropdown(
  //               isDropdownOpen ? null : col.column_name,
  //               isDropdownOpen ? null : e.currentTarget
  //             )
  //           }
  //         >
  //           {/* ... svg ... */}
  //           <svg
  //             width={`${30 * scale}px`}
  //             height={`${30 * scale}px`}
  //             viewBox="0 0 24 24"
  //             fill="none"
  //             xmlns="http://www.w3.org/2000/svg"
  //             style={{ color: "inherit" }}
  //           >
  //             <path
  //               d="M6 18L18 6M18 6V17M18 6H7"
  //               stroke="currentColor"
  //               strokeWidth="2"
  //               strokeLinecap="round"
  //               strokeLinejoin="round"
  //             />
  //           </svg>
  //         </div>

  //         {/* == 1. ВЕРХНИЙ РЯД: Заголовок == */}
  //         <div
  //           style={{
  //             display: "flex",
  //             justifyContent: "space-between",
  //             alignItems: "center",
  //           }}
  //         >
  //           {/* Иконка + Заголовок */}
  //           <div style={{ display: "flex", alignItems: "center" }}>
  //             <OverlayTrigger
  //               placement="top"
  //               overlay={<Tooltip>{col.description || columnTitle}</Tooltip>}
  //             >
  //               <h6
  //                 style={{
  //                   width: `${250 * scale}px`,
  //                   color: "#FFF",
  //                   fontFamily: "var(--font-family-base)",
  //                   fontSize: `${25 * scale}px`,
  //                   fontStyle: "normal",
  //                   fontWeight: "300",
  //                   lineHeight: `${30 * scale}px`,
  //                   margin: 0,
  //                   cursor: "help",
  //                   whiteSpace: "nowrap",
  //                   overflow: "hidden",
  //                   textOverflow: "ellipsis",
  //                 }}
  //               >
  //                 {columnTitle}
  //               </h6>
  //             </OverlayTrigger>
  //             {/* Иконки из скриншота */}
  //             <span
  //               style={{
  //                 fontSize: `${18 * scale}px`,
  //                 marginLeft: `${10 * scale}px`,
  //                 lineHeight: 1,
  //               }}
  //             >
  //               {titleIcons[columnTitle] || "📞"}
  //             </span>
  //           </div>
  //         </div>
  //         {/* Конец Верхнего Ряда */}

  //         {/* == 2. НОВАЯ ЗОНА ГРАФИКА == */}
  //         <div style={chartAreaStyle}>
  //           {/* 2.1. Ряд с цветными сегментами */}
  //           <div style={segmentsRowStyle}>
  //             {col.options.map((opt, idx) => (
  //               <div
  //                 key={idx}
  //                 style={{
  //                   ...segmentStyle,
  //                   // ❗️ Вот изменения для пропорциональной ширины:
  //                   flexGrow: opt.percentage, // Используем % как вес
  //                   flexShrink: 0,           // Не сжимаем
  //                   flexBasis: "0%",         // Начальная ширина 0
  //                   background: colors[idx % colors.length],
  //                 }}
  //                 onClick={() => handleListClick(opt.label)}
  //                 onMouseOver={(e) => (e.currentTarget.style.filter = "brightness(1.2)")}
  //                 onMouseOut={(e) => (e.currentTarget.style.filter = "brightness(1)")}
  //               >
  //                 <span style={segmentTextStyle}>
  //                   {Math.round(opt.percentage)}
  //                 </span>
  //               </div>
  //             ))}
  //           </div>

  //           {/* 2.2. Ряд с иконками/метками */}
  //           <div style={iconsRowStyle}>
  //             {col.options.map((opt, idx) => (
  //               <div
  //                 key={idx}
  //                 style={{
  //                   ...iconWrapperStyle,
  //                   // ❗️ Синхронизируем ширину с сегментами выше
  //                   flexGrow: opt.percentage,
  //                   flexShrink: 0,
  //                   flexBasis: "0%",
  //                 }}
  //               >
  //                 {/* TODO: Здесь можно рендерить иконку на основе opt.label */}
  //                 {opt.label}
  //               </div>
  //             ))}
  //           </div>
  //         </div>
  //         {/* == Конец ЗОНЫ ГРАФИКА == */}

  //       </div>
  //     </div>
  //   );
  // };

  // Убедитесь, что `React`, `OverlayTrigger`, `Tooltip` и `Maps`
  // доступны в этой области видимости (импортированы или определены выше).
  // Также предполагается, что `hoverState` и `setHoverState` определены
  // в родительском компоненте, как мы делали в прошлый раз.

  const renderListColumn = (col) => {
    // ❗️ 1. Коэффициент масштабирования
    const scale = 0.5; // 0.5 = 50% размера

    // ❗️❗️ ИЗМЕНЕНИЕ 1: Новая высота области бара (166px - 10%)
    const topClearance = 30; // 30px (до scale) для тултипа
    const originalBarAreaHeight = 166;
    const barAreaHeight = originalBarAreaHeight - topClearance; // Новая высота = 136px
    const originalMarginTop = 20;
    const chartMarginTop = originalMarginTop + topClearance; // Новая M-top = 50px

    const colors = [
      "#84cc16", // lime
      "#eab308", // yellow
      "#f59e0b", // amber
      "#ef4444", // red
      "#8b5cf6", // violet
      "#06b6d4", // cyan
      "#ec4899", // pink
      "#10b981", // emerald
      "#6366f1", // indigo
    ];
    const titleIcons = {
      Источник: "📞 ✈️ 📷", // 📷 - как замена Instagram
      // ... другие заголовки
    };

    const handleListClick = (optionLabel) => {
      const columnFilters = {
        [col.column_name]: optionLabel,
      };
      navigate(
        `/calls?column_filters=${encodeURIComponent(JSON.stringify(columnFilters))}`
      );
    };

    const cornerIconStyle = {
      width: `${61 * scale}px`,
      height: `${61 * scale}px`,
      flexShrink: 0,
      borderRadius: "50%",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      background: "rgba(0, 0, 0, 0.81)",
      color: "#3D4559",
      position: "absolute",
      top: `${15 * scale}px`,
      right: `${15 * scale}px`,
      cursor: "pointer",
      zIndex: 10,
    };

    const cardStyle = {
      fontFamily: "var(--font-family-base)",
      borderRadius: `${50 * scale}px`,
      background:
        "linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)",
      boxShadow: `-${1 * scale}px ${1 * scale}px ${2 * scale}px 0 #283044 inset, 0 ${4 * scale}px ${40 * scale}px 0 rgba(0, 0, 0, 0.25)`,
      backdropFilter: `blur(${7.5 * scale}px)`,
      padding: `${30 * scale}px`,
      position: "relative",
      overflow: "hidden",
      width: `${680.136 * scale}px`,
      height: `${303.999 * scale}px`,
      boxSizing: "border-box",
    };

    // == СТИЛИ ГРАФИКА (С ИЗМЕНЕННОЙ ВЫСОТОЙ И ОТСТУПОМ) ==

    const chartContainerStyle = {
      width: `${(30 + 584) * scale}px`,
      // ❗️❗️ ИЗМЕНЕНИЕ 2: Используем barAreaHeight
      height: `${(barAreaHeight + 40) * scale}px`, // 136px + 40px (для меток)
      flexShrink: 0,
      display: "flex",
      position: "relative",
      // ❗️❗️ ИЗМЕНЕНИЕ 3: Используем chartMarginTop
      marginTop: `${chartMarginTop * scale}px`, // 50px
      marginLeft: `${10 * scale}px`,
    };

    const yAxisStyle = {
      display: "flex",
      flexDirection: "column",
      justifyContent: "space-between",
      // ❗️❗️ ИЗМЕНЕНИЕ 2: Используем barAreaHeight
      height: `${barAreaHeight * scale}px`, // 136px
      width: `${30 * scale}px`,
      flexShrink: 0,
      position: "relative",
      top: 0,
    };

    const yAxisLabelStyle = {
      color: "#3C4253",
      fontFamily: "var(--font-family-base)",
      fontSize: `${10 * scale}px`,
      // ... (остальные стили)
      lineHeight: 1,
      textAlign: "right",
      paddingRight: `${5 * scale}px`,
    };

    const gradationLinesStyle = {
      position: "absolute",
      top: 0,
      // ❗️❗️ ИЗМЕНЕНИЕ 2: Используем barAreaHeight
      height: `${barAreaHeight * scale}px`, // 136px
      left: `${30 * scale}px`,
      right: 0,
      width: `${584 * scale}px`,
      display: "flex",
      flexDirection: "column",
      justifyContent: "space-between",
    };

    const lineStyle = {
      height: `${2 * scale}px`,
      background: "#161C2A",
      width: "100%",
    };

    const barsAreaStyle = {
      position: "absolute",
      top: 0,
      // ❗️❗️ ИЗМЕНЕНИЕ 2: Используем barAreaHeight
      height: `${(barAreaHeight + 40) * scale}px`, // 136px + 40px
      left: `${30 * scale}px`,
      width: `${584 * scale}px`,
      display: "flex",
      justifyContent: "flex-start",
      alignItems: "flex-start",
      padding: 0,
      zIndex: 2,
      gap: `${28 * scale}px`,
    };

    const barColumnStyle = {
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      height: "100%",
      justifyContent: "flex-start",
      position: "relative",
    };

    const barWidth = `${40 * scale}px`;

    const barTrackStyle = {
      position: "relative",
      // ❗️❗️ ИЗМЕНЕНИЕ 2: Используем barAreaHeight
      height: `${barAreaHeight * scale}px`, // 136px
      width: barWidth,
      background: "#000",
      borderRadius: `${19.641 * scale}px`,
      overflow: "hidden",
      flexShrink: 0,
    };

    const barLabelStyle = {
      color: "#787B84",
      fontFamily: "var(--font-family-base)",
      fontSize: `${12 * scale}px`,
      // ... (остальные стили)
      lineHeight: 1.2,
      marginTop: `${8 * scale}px`,
      textAlign: "center",
      width: barWidth,
      whiteSpace: "normal",
      wordBreak: "break-word",
    };

    const gradationValues = [100, 80, 60, 40, 20, 0];
    const isDropdownOpen = showMetricDropdown === col.column_name;
    const columnTitle = getColumnTitle(col, t, i18n.language);

    // ❗️❗️ ИЗМЕНЕНИЕ 4: Стили тултипа (позиция НАД баром)
    const tooltipBubbleStyle = {
      position: "absolute",
      // Позиционирование: НАД баром, по центру
      top: `${-topClearance * scale}px`, // Используем нашу константу ( -30 * 0.5 = -15px )
      left: "50%",
      transform: "translateX(-50%)", // Центрируем по горизонтали

      // Стили овала
      width: `${54 * scale}px`,
      height: `${26 * scale}px`,
      borderRadius: `${13 * scale}px`,

      // Эффекты
      background: "rgba(255, 255, 255, 0.30)",
      boxShadow: `-${0.2 * scale}px ${0.2 * scale}px ${1 * scale}px 0 rgba(255, 255, 255, 0.25) inset`,
      filter: `drop-shadow(0 ${3 * scale}px ${7 * scale}px rgba(0, 0, 0, 0.25))`,
      backdropFilter: `blur(${2.5 * scale}px)`,

      // Центрирование текста
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      zIndex: 20,
      pointerEvents: "none",
    };

    const tooltipTextStyle = (isPositive) => ({
      fontFamily: "var(--font-family-base)",
      fontSize: `${11 * scale}px`,
      fontStyle: "normal",
      fontWeight: 500,
      lineHeight: 1,
      color: isPositive ? "#16EE9D" : "#FB4040",
      whiteSpace: "nowrap",
    });

    return (
      <div
        key={col.column_name}
        style={{
          position: "relative",
          marginBottom: `${16 * scale}px`,
        }}
      >
        {/* == КАРТОЧКА == */}
        <div style={cardStyle}>
          {/* Иконка в правом углу */}
          <div
            style={cornerIconStyle}
            onClick={(e) =>
              setShowMetricDropdown(
                isDropdownOpen ? null : col.column_name,
                isDropdownOpen ? null : e.currentTarget
              )
            }
          >
            {/* ... (svg стрелки) ... */}
            <svg
              width={`${30 * scale}px`}
              height={`${30 * scale}px`}
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              style={{ color: "inherit" }}
            >
              <path
                d="M6 18L18 6M18 6V17M18 6H7"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          {/* == 1. ВЕРХНИЙ РЯД: Заголовок == */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            {/* ... (код заголовка) ... */}
            <div style={{ display: "flex", alignItems: "center" }}>
              <span
                style={{
                  fontSize: `${18 * scale}px`,
                  marginLeft: `${10 * scale}px`,
                  marginRight: `${10 * scale}px`,
                  lineHeight: 1,
                }}
              >
                {titleIcons[columnTitle] || "📞"}
              </span>
              <OverlayTrigger
                placement="top"
                overlay={<Tooltip>{col.description || columnTitle}</Tooltip>}
              >
                <h6
                  style={{
                    width: `${250 * scale}px`,
                    color: "#FFF",
                    fontFamily: "var(--font-family-base)",
                    fontSize: `${25 * scale}px`,
                    fontStyle: "normal",
                    fontWeight: "300",
                    lineHeight: `${30 * scale}px`,
                    margin: 0,
                    cursor: "help",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {columnTitle}
                </h6>
              </OverlayTrigger>
            </div>
          </div>

          {/* == 2. ЗОНА ГРАФИКА (теперь ниже и короче) == */}
          <div style={chartContainerStyle}>
            {/* Y-Axis Метки */}
            <div style={yAxisStyle}>
              {gradationValues.map((val) => (
                <span key={val} style={yAxisLabelStyle}>
                  {val}
                </span>
              ))}
            </div>
            {/* Линии Градации (позади) */}
            <div style={gradationLinesStyle}>
              {gradationValues.map((val) => (
                <div
                  key={val}
                  style={{
                    ...lineStyle,
                    background: "#161C2A",
                  }}
                />
              ))}
            </div>

            {/* Область Баров (поверх) */}
            <div style={barsAreaStyle}>
              {Array(9)
                .fill(null)
                .map((_, idx) => {
                  const opt = col.options[idx];
                  const percentage = opt ? opt.percentage : 0;
                  const label = opt ? opt.label : "—";
                  const labelColor =
                    opt && percentage > 0
                      ? colors[idx % colors.length]
                      : "#787B84";
                  const isClickable = opt ? true : false;

                  const trendValue = opt?.trend;
                  const isPositiveTrend = parseFloat(trendValue) >= 0;

                  const isHovered =
                    hoverState.colName === col.column_name &&
                    hoverState.barIndex === idx;

                  return (
                    <div
                      key={idx}
                      style={barColumnStyle}
                      onMouseEnter={() =>
                        setHoverState({
                          colName: col.column_name,
                          barIndex: idx,
                        })
                      }
                      onMouseLeave={() =>
                        setHoverState({ colName: null, barIndex: null })
                      }
                    >
                      {/* Рендеринг тултипа */}
                      {isHovered && trendValue !== null && trendValue !== undefined && (
                        <div style={tooltipBubbleStyle}>
                          <span style={tooltipTextStyle(isPositiveTrend)}>
                            {isPositiveTrend ? "+" : ""}
                            {trendValue}%
                          </span>
                        </div>
                      )}
                      {/* Конец блока тултипа */}

                      {/* 1. Трек Бара (область графика 136px) */}
                      <div style={barTrackStyle}>
                        {/* ... (Заполнение Бара и "0" для пустого) ... */}
                        {percentage > 0 && (
                          <div
                            style={{
                              position: "absolute",
                              bottom: 0,
                              left: 0,
                              right: 0,
                              height: `${percentage}%`,
                              background: "#BEFF1D",
                              borderRadius: `${19.641 * scale}px`,
                              display: "flex",
                              alignItems: "flex-start",
                              justifyContent: "center",
                              paddingTop: `${5 * scale}px`,
                              cursor: isClickable ? "pointer" : "default",
                              transition: "height 0.3s ease",
                            }}
                            onClick={
                              isClickable
                                ? () => handleListClick(label)
                                : undefined
                            }
                          >
                            <span
                              style={{
                                color: "#0F1119",
                                fontFamily: "var(--font-family-base)",
                                fontSize: `${14 * scale}px`,
                                fontWeight: 500,
                              }}
                            >
                              {Math.round(percentage)}
                            </span>
                          </div>
                        )}
                        {percentage <= 0 && (
                          <span
                            style={{
                              position: "absolute",
                              bottom: `${5 * scale}px`,
                              left: 0,
                              right: 0,
                              textAlign: "center",
                              color: "#787B84",
                              fontFamily: "var(--font-family-base)",
                              fontSize: `${14 * scale}px`,
                              fontWeight: 500,
                            }}
                          >
                            0
                          </span>
                        )}
                      </div>

                      {/* 2. Метка под баром (область меток 40px) */}
                      <div style={{ ...barLabelStyle, color: labelColor }}>
                        {label}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      </div>
    );
  };

  // --- КОНЕЦ ФУНКЦИИ ---

  // --- КОНЕЦ ОБНОВЛЕННОЙ ФУНКЦИИ (v3) ---

  // --- КОНЕЦ ОБНОВЛЕННОЙ ФУНКЦИИ ---

  // const renderListColumn = (col) => {
  //   const colors = [
  //     "#84cc16",
  //     "#eab308",
  //     "#f59e0b",
  //     "#ef4444",
  //     "#8b5cf6",
  //     "#06b6d4",
  //   ];

  //   return (
  //     <Col lg={4} md={6} key={col.column_name} style={{ marginBottom: "16px" }}>
  //       <Card>
  //         <CardBody>
  //           <OverlayTrigger
  //             placement="top"
  //             overlay={
  //               <Tooltip>
  //                 {col.description || getColumnTitle(col, t, i18n.language)}
  //               </Tooltip>
  //             }
  //           >
  //             <h6
  //               style={{
  //                 fontSize: "var(--font-size-base)",
  //                 fontWeight: "var(--font-weight-medium)",
  //                 marginBottom: "12px",
  //                 cursor: "help",
  //                 borderBottom: "1px dotted #999",
  //                 display: "inline-block",
  //               }}
  //             >
  //               {getColumnTitle(col, t, i18n.language)}
  //             </h6>
  //           </OverlayTrigger>

  //           {col.options.map((opt, idx) => (
  //             <div key={idx} style={{ marginBottom: "12px" }}>
  //               {/* Progress bar */}
  //               <div
  //                 style={{
  //                   height: "22px",
  //                   background: "#e9ecef",
  //                   borderRadius: "8px",
  //                   overflow: "hidden",
  //                   marginBottom: "8px",
  //                 }}
  //               >
  //                 <div
  //                   style={{
  //                     width: `${opt.percentage}%`,
  //                     height: "100%",
  //                     background: colors[idx % colors.length],
  //                     transition: "width 0.3s ease",
  //                   }}
  //                 />
  //               </div>

  //               {/* Labels below */}
  //               <div
  //                 style={{
  //                   display: "flex",
  //                   justifyContent: "space-between",
  //                   fontSize: "var(--font-size-sm)",
  //                 }}
  //               >
  //                 <span>{opt.label}</span>
  //                 <div
  //                   style={{
  //                     display: "flex",
  //                     alignItems: "center",
  //                     gap: "4px",
  //                   }}
  //                 >
  //                   <span>{opt.percentage}%</span>
  //                   {opt.trend !== null && renderTrendBadge(opt.trend)}
  //                 </div>
  //               </div>
  //             </div>
  //           ))}
  //         </CardBody>
  //       </Card>
  //     </Col>
  //   );
  // };

  if (loading) {
    return (
      <div className="text-center py-5">
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">Loading...</span>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Refresh Button - Floating */}
      <button
        className="refresh-button-glassmorphism"
        onClick={() => fetchStats()}
        title={t("common.refresh") || "Refresh"}
        style={{
          position: "fixed",
          top: "85px",
          left: "170px",
          zIndex: 1040,
          width: "65px",
          height: "65px",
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

      {/* Filter Button - Floating (this uses columnsButtonRef) */}
      <button
        ref={columnsButtonRef}
        className="filter-button-glassmorphism"
        onClick={() => setShowColumnsDropdown(!showColumnsDropdown)}
        title={t("common.filter") || "Filter"}
        style={{
          position: "fixed",
          top: "85px",
          left: "250px",
          zIndex: 1040,
          height: "65px",
          minWidth: "160px",
          padding: "0 24px",
          borderRadius: "50px",
          background:
            "linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)",
          border: "1px solid rgba(255, 255, 255, 0.08)",
          color: "#787B84",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: "12px",
          cursor: "pointer",
          backdropFilter: "blur(7.5px)",
          WebkitBackdropFilter: "blur(7.5px)",
          boxShadow:
            "-1px 1px 2px 0 #283044 inset, 0 4px 40px 0 rgba(0, 0, 0, 0.25)",
          fontSize: "15px",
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
              top: "85px",
              right: "200px",
              zIndex: 1040,
              width: "65px",
              height: "65px",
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

      {/* Export Button - Floating */}
      <button
        className="export-button-glassmorphism"
        onClick={exportToCSV}
        title={t("common.export") || "Export"}
        style={{
          position: "fixed",
          top: "85px",
          right: "120px",
          zIndex: 1040,
          width: "65px",
          height: "65px",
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

      <Card
        style={{
          marginTop: "60px",
          background: "transparent",
          border: "none",
          boxShadow: "none",
        }}
      >
        <CardHeader
          style={{
            background: "transparent",
            border: "none",
            marginTop: "80px",
          }}
        >
          <p className="text-muted mb-0" style={{ fontSize: '14px' }}>
            {t("dashboard.dashboardTotal")}:{" "}
            {formatNumberAbbreviated(stats?.total_calls || 0)}{" "}
            {t("dashboard.calls")} / 9 {t("dashboard.activeSpeakers")}
          </p>
        </CardHeader>

        <CardBody
          style={{
            background: "transparent",
            maxWidth: `1101,481px`, // <-- 2155.01px
            margin: "0px",
            paddindTop: "0px",
          }}
        >
          {/* Objections TreeMap Section */}
          <ObjectionsTreeMap timeFilter={timeFilter} dateRange={dateRange} />

          {isMobile ? (
            // MOBILE LAYOUT
            <>
              {/* Number Columns - 2 per row, last card 100% if odd */}
              {filteredStats?.number_columns && filteredStats.number_columns.length > 0 && (
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "16px",
                    paddingBottom: "20px",
                  }}
                >
                  {filteredStats.number_columns.map((col, index) => {
                    const isLastOdd =
                      filteredStats.number_columns.length % 2 === 1 &&
                      index === filteredStats.number_columns.length - 1;

                    return (
                      <div
                        key={col.column_name}
                        className={isLastOdd ? "mobile-card-wrapper-full" : "mobile-card-wrapper-half"}
                        style={{
                          flex: isLastOdd ? "1 1 100%" : "1 1 calc(50% - 8px)",
                          minWidth: isLastOdd ? "100%" : "calc(50% - 8px)",
                          maxWidth: isLastOdd ? "100%" : "calc(50% - 8px)",
                        }}
                      >
                        {renderNumberColumn(col)}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Boolean Columns - Vertical Stack */}
              {filteredStats?.boolean_columns && filteredStats.boolean_columns.length > 0 && (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "16px",
                    paddingBottom: "20px",
                  }}
                >
                  {filteredStats.boolean_columns.map(renderBooleanColumn)}
                </div>
              )}

              {/* List Columns - Vertical Stack */}
              {filteredStats?.list_columns && filteredStats.list_columns.length > 0 && (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "16px",
                    paddingBottom: "20px",
                  }}
                >
                  {filteredStats.list_columns.map(renderListColumn)}
                </div>
              )}

              {/* Text Columns - Vertical Stack */}
              {filteredStats?.text_columns && filteredStats.text_columns.length > 0 && (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "16px",
                  }}
                >
                  {filteredStats.text_columns.map(renderTextColumn)}
                </div>
              )}
            </>
          ) : (
            // DESKTOP LAYOUT
            <>
              {/* Number Columns - First Row(s) */}
              {filteredStats?.number_columns &&
                filteredStats.number_columns.length > 0 && (
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: `${33.301 * scale}px`, // 33.301px
                      paddingBottom: `${33.301 * scale}px`, // 20px
                    }}
                  >
                    {filteredStats.number_columns.map(renderNumberColumn)}
                  </div>
                )}

              {/* Text/List/Boolean Columns - Dynamic Layout (only show non-empty columns) */}
              {(filteredStats?.text_columns?.length > 0 ||
                filteredStats?.list_columns?.length > 0 ||
                filteredStats?.boolean_columns?.length > 0) && (
                  <div
                    style={{
                      display: "flex",
                      gap: `${33.301 * scale}px`,
                      alignItems: "flex-start",
                    }}
                  >
                    {/* Text Columns - only render if has items */}
                    {filteredStats?.text_columns?.length > 0 && (
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: `${33.301 * scale}px`,
                          flex: "0 0 auto",
                          minWidth: `${680.136 * scale}px`,
                          maxWidth: `${680.136 * scale}px`,
                        }}
                      >
                        {filteredStats.text_columns.map(renderTextColumn)}
                      </div>
                    )}

                    {/* List Columns - only render if has items */}
                    {filteredStats?.list_columns?.length > 0 && (
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: `${33.301 * scale}px`,
                          flex: "0 0 auto",
                          minWidth: `${680.136 * scale}px`,
                          maxWidth: `${680.136 * scale}px`,
                        }}
                      >
                        {filteredStats.list_columns.map(renderListColumn)}
                      </div>
                    )}

                    {/* Boolean Columns - only render if has items */}
                    {filteredStats?.boolean_columns?.length > 0 && (
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: `${33.301 * scale}px`,
                          flex: "0 0 auto",
                          minWidth: `${680.136 * scale}px`,
                          maxWidth: `${680.136 * scale}px`,
                        }}
                      >
                        {filteredStats.boolean_columns.map(renderBooleanColumn)}
                      </div>
                    )}
                  </div>
                )}
            </>
          )}

        </CardBody>
      </Card>

      {/* Columns Dropdown */}
      <DashboardColumnsDropdown
        show={showColumnsDropdown}
        onClose={() => setShowColumnsDropdown(false)}
        anchorEl={columnsButtonRef.current}
        columns={columns}
        onApplyFilter={handleApplyColumnsFilter}
        initialSelection={getInitialColumnSelection()}
      />

      {/* Metric Selector Dropdown */}
      {dropdown.position &&
        (() => {
          const columnName = dropdown.columnName;
          const currentMetric = numberMetrics[columnName] || "min";
          const metrics = [
            { key: "min", label: t("dashboard.minimum") },
            { key: "max", label: t("dashboard.maximum") },
            { key: "avg", label: t("dashboard.average") },
            { key: "std", label: t("dashboard.standart") },
          ];

          const safeScale = scale || 1;

          return (
            <div
              id={`metric-dropdown-${columnName}`}
              style={{
                position: "fixed",
                top: `${dropdown.position.top}px`,
                left: `${dropdown.position.left}px`,
                zIndex: 1051,

                width: `${212 * safeScale}px`,
                // ❗️ Убираем фиксированную высоту у родительского контейнера,
                // ❗️ чтобы он мог сам подстраиваться под контент.
                // height: `${206 * safeScale}px`,
                flexShrink: 0,
                borderRadius: `${29 * safeScale}px`,
                background:
                  "linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)",
                boxShadow: `${-1 * safeScale}px ${1 * safeScale}px ${2 * safeScale}px 0 #283044 inset, 0 ${4 * safeScale}px ${40 * safeScale}px 0 rgba(0, 0, 0, 0.25)`,
                backdropFilter: `blur(${7.5 * safeScale}px)`,

                padding: `${8 * safeScale}px`,
                boxSizing: "border-box",
                display: "flex",
                flexDirection: "column",
                gap: `${4 * safeScale}px`,
              }}
            >
              {metrics.map((metric) => {
                const isActive = currentMetric === metric.key;

                return (
                  <div
                    key={metric.key}
                    onClick={() => {
                      handleMetricChange(columnName, metric.key);
                      setShowMetricDropdown(null, null);
                    }}
                    style={{
                      display: "flex",
                      // ❗️ Убираем фиксированную высоту. Пусть контент определяет высоту.
                      // height: `${33 * safeScale}px`,
                      padding: `${4 * safeScale}px ${17 * safeScale}px`, // ❗️ Скорректированный padding для вертикального отступа
                      alignItems: "center", // ❗️ Изменил на 'center' для лучшего выравнивания
                      gap: `${10 * safeScale}px`,
                      alignSelf: "stretch",
                      borderRadius: `${50 * safeScale}px`,
                      cursor: "pointer",
                      transition: "all 0.2s ease-in-out",
                      background: isActive ? "#BEFF1D" : "transparent",
                    }}
                  >
                    <span
                      style={{
                        fontFamily: "var(--font-family-base)",
                        fontSize: `${18 * safeScale}px`,
                        fontStyle: "normal",
                        fontWeight: "400",
                        lineHeight: `${30 * safeScale}px`,
                        transition: "color 0.2s ease-in-out",
                        color: isActive ? "#000" : "#FFF",
                        opacity: isActive ? 1 : 0.6,
                        // ❗️ Позволяем тексту переноситься
                        whiteSpace: "normal",
                      }}
                    >
                      {metric.label}
                    </span>
                  </div>
                );
              })}
            </div>
          );
        })()}
    </>
  );
};

export default DashboardPage;
