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

// Импортируйте иконки, которые вам нужны
// Убедитесь, что пути 'src/assets/icons/...' верные
import starIcon from "../../../assets/icons/star_score.svg";
import handshakeIcon from "../../../assets/icons/close_deal.svg";
import presentationIcon from "../../../assets/icons/presentation.svg"; // Пример
import discoveryIcon from "../../../assets/icons/maximize_arrow.svg"; // Пример
import openingIcon from "../../../assets/icons/open_arrow.svg"; // Пример
import objectionIcon from "../../../assets/icons/complains.svg"; // Пример

const DashboardPage = () => {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const columnsButtonRef = useRef(null);
  const { timeFilter, dateRange, clearTimeFilter } = useGlobalTimeFilter();
  const [stats, setStats] = useState(null);
  const [columns, setColumns] = useState([]);
  const [selectedColumns, setSelectedColumns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showColumnsDropdown, setShowColumnsDropdown] = useState(false);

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
  const [showMetricDropdown, setShowMetricDropdown] = useState(null); // columnName or null
  const metricButtonRefs = useRef({}); // Store refs for each metric button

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
            getColumnTitle(col, t)
              .toLowerCase()
              .includes(searchQuery.toLowerCase()) &&
            selectedColumns.includes(col.column_name)
        ),
        boolean_columns: stats.boolean_columns?.filter(
          (col) =>
            getColumnTitle(col, t)
              .toLowerCase()
              .includes(searchQuery.toLowerCase()) &&
            selectedColumns.includes(col.column_name)
        ),
        list_columns: stats.list_columns?.filter(
          (col) =>
            getColumnTitle(col, t)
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
            getColumnTitle(col, t),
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
            getColumnTitle(col, t),
            "Boolean",
            "Yes %",
            col.yes_percentage,
            col.yes_trend || "-",
          ].join(",")
        );
        rows.push(
          [
            getColumnTitle(col, t),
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
              getColumnTitle(col, t),
              "List",
              opt.label,
              `${opt.percentage}%`,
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

  const renderBooleanColumnDefault = (col) => {
    // -------------------------------------------------------------------
    // ❗️ ВЕТКА 1: Это "особая" колонка (total_score, opening_score, etc.)
    // -------------------------------------------------------------------
    if (specialScoreColumns.includes(col.column_name)) {
      // Берем данные, как в renderBooleanColumn
      const yesVal = col.yes_percentage;
      const yesTrend = col.yes_trend;
      const cardType =
        col.column_name === "total_score" ? "total_score" : "default";

      // Handler для клика (как в renderBooleanColumn)
      const handleSpecialClick = () => {
        const columnFilters = { [col.column_name]: "Да" };
        navigate(
          `/calls?column_filters=${encodeURIComponent(JSON.stringify(columnFilters))}`
        );
      };

      return (
        <div
          key={col.column_name}
          onClick={handleSpecialClick}
          style={{ cursor: "pointer" }}
          title={`Нажмите, чтобы отфильтровать по "${getColumnTitle(col, t)}: Да"`}
        >
          <NewStatCard
            cardType={cardType} // 'total_score' или 'default'
            title={getColumnTitle(col, t)}
            subtitle={"Процент 'Да'"} // Подзаголовок
            value={parseFloat(yesVal || 0).toFixed(1)} // Значение из yes_percentage
            trend={yesTrend} // Тренд из yes_trend
            iconSrc={columnIcons[col.column_name] || defaultIcon}
          />
        </div>
      );
    }
  };

  const renderNumberColumn = (col) => {
    const qualityColumnsMaxScores = {
      opening_score: 10,
      discovery_score: 25,
      presentation_score: 30,
      objection_score: 20,
      closing_score: 15,
      total_score: 100,
    };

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
          title={getColumnTitle(col, t)}
          subtitle={metricData.label}
          value={totalValue.toFixed(1)}
          trend={metricData.trend}
          iconSrc={columnIcons[col.column_name]}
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
        title={getColumnTitle(col, t)}
        subtitle={metricData.label}
        value={mainValue}
        trend={metricData.trend}
        iconSrc={columnIcons[col.column_name]}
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

  const renderBooleanColumn = (col) => {
    const yesVal = col.yes_percentage;
    const noVal = col.no_percentage;

    // Handler to navigate to calls page with column filter
    const handleBooleanClick = (value) => {
      const columnFilters = {
        [col.column_name]: value, // Value should be string, not array
      };
      navigate(
        `/calls?column_filters=${encodeURIComponent(JSON.stringify(columnFilters))}`
      );
    };

    return (
      <Col lg={4} md={6} key={col.column_name} style={{ marginBottom: "16px" }}>
        <Card>
          <CardBody>
            <OverlayTrigger
              placement="top"
              overlay={
                <Tooltip>{col.description || getColumnTitle(col, t)}</Tooltip>
              }
            >
              <h6
                style={{
                  fontSize: "var(--font-size-base)",
                  fontWeight: "var(--font-weight-medium)",
                  marginBottom: "12px",
                  cursor: "help",
                  borderBottom: "1px dotted #999",
                  display: "inline-block",
                }}
              >
                {getColumnTitle(col, t)}
              </h6>
            </OverlayTrigger>

            {/* Progress bar */}
            <div
              style={{
                display: "flex",
                height: "40px",
                borderRadius: "8px",
                overflow: "hidden",
                marginBottom: "12px",
              }}
            >
              <div
                onClick={() => handleBooleanClick("Да")}
                style={{
                  width: `${yesVal}%`,
                  background: "#28a745",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "white",
                  fontSize: "var(--font-size-base)",
                  fontWeight: "var(--font-weight-medium)",
                  cursor: "pointer",
                  transition: "opacity 0.2s",
                }}
                onMouseEnter={(e) => (e.currentTarget.style.opacity = "0.8")}
                onMouseLeave={(e) => (e.currentTarget.style.opacity = "1")}
              >
                {yesVal > 10 && `${yesVal}%`}
              </div>
              <div
                onClick={() => handleBooleanClick("Нет")}
                style={{
                  width: `${noVal}%`,
                  background: "#fd7e14",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "white",
                  fontSize: "var(--font-size-base)",
                  fontWeight: "var(--font-weight-medium)",
                  cursor: "pointer",
                  transition: "opacity 0.2s",
                }}
                onMouseEnter={(e) => (e.currentTarget.style.opacity = "0.8")}
                onMouseLeave={(e) => (e.currentTarget.style.opacity = "1")}
              >
                {noVal > 10 && `${noVal}%`}
              </div>
            </div>

            {/* Legend */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: "var(--font-size-sm)",
              }}
            >
              <div
                onClick={() => handleBooleanClick("Да")}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "4px",
                  cursor: "pointer",
                }}
              >
                <div
                  style={{
                    width: "12px",
                    height: "12px",
                    background: "#28a745",
                    borderRadius: "2px",
                  }}
                />
                <span>{yesVal}%</span>
                {col.yes_trend !== null && renderTrendBadge(col.yes_trend)}
              </div>
              <div
                onClick={() => handleBooleanClick("Нет")}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "4px",
                  cursor: "pointer",
                }}
              >
                <div
                  style={{
                    width: "12px",
                    height: "12px",
                    background: "#fd7e14",
                    borderRadius: "2px",
                  }}
                />
                <span>{noVal}%</span>
                {col.no_trend !== null && renderTrendBadge(col.no_trend)}
              </div>
            </div>
          </CardBody>
        </Card>
      </Col>
    );
  };

  const renderListColumn = (col) => {
    const colors = [
      "#84cc16",
      "#eab308",
      "#f59e0b",
      "#ef4444",
      "#8b5cf6",
      "#06b6d4",
    ];

    return (
      <Col lg={4} md={6} key={col.column_name} style={{ marginBottom: "16px" }}>
        <Card>
          <CardBody>
            <OverlayTrigger
              placement="top"
              overlay={
                <Tooltip>{col.description || getColumnTitle(col, t)}</Tooltip>
              }
            >
              <h6
                style={{
                  fontSize: "var(--font-size-base)",
                  fontWeight: "var(--font-weight-medium)",
                  marginBottom: "12px",
                  cursor: "help",
                  borderBottom: "1px dotted #999",
                  display: "inline-block",
                }}
              >
                {getColumnTitle(col, t)}
              </h6>
            </OverlayTrigger>

            {col.options.map((opt, idx) => (
              <div key={idx} style={{ marginBottom: "12px" }}>
                {/* Progress bar */}
                <div
                  style={{
                    height: "22px",
                    background: "#e9ecef",
                    borderRadius: "8px",
                    overflow: "hidden",
                    marginBottom: "8px",
                  }}
                >
                  <div
                    style={{
                      width: `${opt.percentage}%`,
                      height: "100%",
                      background: colors[idx % colors.length],
                      transition: "width 0.3s ease",
                    }}
                  />
                </div>

                {/* Labels below */}
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "var(--font-size-sm)",
                  }}
                >
                  <span>{opt.label}</span>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "4px",
                    }}
                  >
                    <span>{opt.percentage}%</span>
                    {opt.trend !== null && renderTrendBadge(opt.trend)}
                  </div>
                </div>
              </div>
            ))}
          </CardBody>
        </Card>
      </Col>
    );
  };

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
      {/* Page Title */}
      <Row>
        <Col xs={12}>
          <div className="page-title-box">
            <div>
              <ol className="breadcrumb mb-0">
                <li className="breadcrumb-item">
                  <Link to="/">{t("breadcrumb.home")}</Link>
                </li>
                <div className="mx-1" style={{ height: 24 }}>
                  <IconifyIcon icon="bx:chevron-right" height={16} width={16} />
                </div>
                <li className="breadcrumb-item">
                  <Link to="#">{t("breadcrumb.menu")}</Link>
                </li>
                <div className="mx-1" style={{ height: 24 }}>
                  <IconifyIcon icon="bx:chevron-right" height={16} width={16} />
                </div>
                <li className="breadcrumb-item active">
                  {t("breadcrumb.dashboard")}
                </li>
              </ol>
            </div>
          </div>
        </Col>
      </Row>

      <Card>
        <CardHeader>
          <div className="d-flex justify-content-between align-items-center">
            {/* Left side - Stats and Filters */}
            <div className="d-flex align-items-center gap-2">
              <p className="text-muted mb-0">
                {t("dashboard.dashboardTotal")}:{" "}
                {formatNumberAbbreviated(stats?.total_calls || 0)}{" "}
                {t("dashboard.calls")} / 9 {t("dashboard.activeSpeakers")}
              </p>

              {/* Columns Button */}
              <Button
                ref={columnsButtonRef}
                variant="outline-secondary"
                size="sm"
                onClick={() => setShowColumnsDropdown(!showColumnsDropdown)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  whiteSpace: "nowrap",
                  position: "relative",
                }}
              >
                <IconifyIcon
                  icon="solar:slider-vertical-outline"
                  width={16}
                  height={16}
                />
                {t("filters.columns")} ({selectedColumnsCount})
              </Button>
            </div>

            {/* Right side - Export */}
            <Button
              variant="outline-secondary"
              size="sm"
              onClick={exportToCSV}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
              }}
            >
              <IconifyIcon
                icon="solar:download-outline"
                width={18}
                height={18}
              />
              {t("common.export") || "Export"}
            </Button>
          </div>
        </CardHeader>

        <CardBody>
          {/* Number Columns - First Row(s) */}
          {filteredStats?.number_columns &&
            filteredStats.number_columns.length > 0 && (
              <div
                style={{ display: "flex", flexWrap: "wrap", gap: "33.301px", paddingBottom: "20px" }}
              >
                {filteredStats.number_columns.map(renderNumberColumn)}
              </div>
            )}

          {/* {filteredStats?.boolean_columns &&
            filteredStats.boolean_columns.length > 0 && filteredStats.boolean_columns.length === 0 && (
              <div
                style={{ display: "flex", flexWrap: "wrap", gap: "33.301px" }}
              >
                {filteredStats.number_columns.map(renderBooleanColumnDefault)}
              </div>
            )} */}

          {/* Boolean Columns - Separate Row(s) */}
          {filteredStats?.boolean_columns &&
            filteredStats.boolean_columns.length > 0 && (
              <Row>
                {filteredStats.boolean_columns.map(renderBooleanColumn)}
              </Row>
            )}

          {/* List Columns - Separate Row(s) */}
          {filteredStats?.list_columns &&
            filteredStats.list_columns.length > 0 && (
              <Row>{filteredStats.list_columns.map(renderListColumn)}</Row>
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
      {showMetricDropdown &&
        (() => {
          const position = getMetricDropdownPosition(showMetricDropdown);
          const currentMetric = numberMetrics[showMetricDropdown] || "min";
          const metrics = [
            { key: "min", label: t("dashboard.minimum") },
            { key: "max", label: t("dashboard.maximum") },
            { key: "avg", label: t("dashboard.average") },
            { key: "std", label: t("dashboard.standart") },
          ];

          return (
            <div
              id={`metric-dropdown-${showMetricDropdown}`}
              className="filter-submenu quick-filters-submenu"
              style={{
                position: "fixed",
                top: `${position.top}px`,
                left: `${position.left}px`,
                zIndex: 1051,
                minWidth: "160px",
              }}
            >
              {metrics.map((metric) => (
                <div
                  key={metric.key}
                  className={`filter-submenu-item ${currentMetric === metric.key ? "active" : ""}`}
                  onClick={() =>
                    handleMetricChange(showMetricDropdown, metric.key)
                  }
                  style={{
                    padding: "12px 16px",
                    cursor: "pointer",
                  }}
                >
                  <span>{metric.label}</span>
                </div>
              ))}
            </div>
          );
        })()}
    </>
  );
};

export default DashboardPage;
