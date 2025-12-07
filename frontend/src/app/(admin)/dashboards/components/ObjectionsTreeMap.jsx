import React, { useState, useEffect, useCallback, useRef, useLayoutEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getObjectionMatrix, getObjectionsByOperator } from '@/services/api';
import * as am5 from '@amcharts/amcharts5';
import * as am5hierarchy from '@amcharts/amcharts5/hierarchy';
import am5themes_Animated from '@amcharts/amcharts5/themes/Animated';

const ObjectionsTreeMap = ({ timeFilter, dateRange }) => {
  const { i18n } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const chartRef = useRef(null);
  const rootRef = useRef(null);

  const [loading, setLoading] = useState(true);
  const [categoryData, setCategoryData] = useState(null);
  const [operatorData, setOperatorData] = useState(null);

  const selectedCategory = searchParams.get('obj_category') || null;

  const getCategoryName = useCallback((cat) => {
    const lang = i18n.language;
    if (lang === 'ru' && cat.category_name_ru) return cat.category_name_ru;
    if (lang === 'en' && cat.category_name_en) return cat.category_name_en;
    if (cat.category_name_uz) return cat.category_name_uz;
    return cat.category_name;
  }, [i18n.language]);

  // Fetch data
  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        let params = {};
        if (timeFilter === 'today') params.time_range = 'today';
        else if (timeFilter === 'this_week') params.time_range = 'week';
        else if (timeFilter === 'this_month') params.time_range = 'month';
        else if (timeFilter === 'this_year') params.time_range = 'year';
        else params.time_range = 'all';

        const data = await getObjectionMatrix(params);
        setCategoryData(data);
      } catch (error) {
        console.error('Error fetching objection matrix:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [timeFilter, dateRange]);

  useEffect(() => {
    if (!selectedCategory) {
      setOperatorData(null);
      return;
    }
    const fetchOperators = async () => {
      try {
        let params = { categories: selectedCategory, lang: i18n.language };
        if (timeFilter === 'today') params.time_range = 'today';
        else if (timeFilter === 'this_week') params.time_range = 'week';
        else if (timeFilter === 'this_month') params.time_range = 'month';
        else if (timeFilter === 'this_year') params.time_range = 'year';
        else params.time_range = 'all';

        const data = await getObjectionsByOperator(params);
        setOperatorData(data);
      } catch (error) {
        console.error('Error fetching operator data:', error);
      }
    };
    fetchOperators();
  }, [selectedCategory, timeFilter, dateRange, i18n.language]);

  const handleCategoryClick = useCallback((categoryName) => {
    const newParams = new URLSearchParams(searchParams);
    newParams.set('obj_category', categoryName);
    setSearchParams(newParams, { replace: true });
  }, [searchParams, setSearchParams]);

  const handleOperatorClick = useCallback((operatorName, operatorId) => {
    const params = new URLSearchParams();
    if (operatorId) params.set('operator_id', operatorId);
    if (selectedCategory) params.set('objection_category', selectedCategory);
    if (timeFilter && timeFilter !== 'all_time') params.set('time', timeFilter);
    navigate(`/calls?${params.toString()}`);
  }, [navigate, timeFilter, selectedCategory]);

  const handleBack = useCallback(() => {
    const newParams = new URLSearchParams(searchParams);
    newParams.delete('obj_category');
    setSearchParams(newParams, { replace: true });
  }, [searchParams, setSearchParams]);

  // Create chart
  useLayoutEffect(() => {
    if (loading || !chartRef.current) return;

    if (rootRef.current) {
      rootRef.current.dispose();
    }

    let chartData = [];

    const getIconUrl = (iconName) => {
      if (!iconName) return null;
      const [prefix, name] = iconName.split(':');
      return `https://api.iconify.design/${prefix}/${name}.svg?color=%23000000`;
    };

    if (!selectedCategory && categoryData?.categories) {
      const total = categoryData.categories.reduce((sum, cat) => sum + cat.total_count, 0);
      chartData = categoryData.categories.map(cat => ({
        name: getCategoryName(cat),
        value: cat.total_count,
        score: Math.round(cat.avg_handling_score),
        percent: total > 0 ? Math.round(cat.total_count * 100 / total) : 0,
        categoryName: cat.category_name,
        iconUrl: getIconUrl(cat.icon || 'solar:chat-round-warning-outline')
      }));
    } else if (selectedCategory && operatorData?.data) {
      const total = operatorData.data.reduce((sum, op) => sum + op.objection_count, 0);
      chartData = operatorData.data.map(op => ({
        name: op.operator_name,
        value: op.objection_count,
        score: Math.round(op.avg_handling_score),
        percent: total > 0 ? Math.round(op.objection_count * 100 / total) : 0,
        operatorId: op.operator_id,
        operatorName: op.operator_name,
        iconUrl: null
      }));
    }

    if (chartData.length === 0) return;

    const root = am5.Root.new(chartRef.current);
    rootRef.current = root;

    // Remove amCharts logo
    root._logo?.dispose();

    // Custom theme
    const myTheme = am5.Theme.new(root);

    myTheme.rule("RoundedRectangle", ["hierarchy", "node", "shape", "depth1"]).setAll({
      strokeWidth: 2,
      stroke: am5.color(0x1A1F2C)
    });

    // Labels will be shown via template below

    root.setThemes([
      am5themes_Animated.new(root),
      myTheme
    ]);

    // Create container
    const container = root.container.children.push(
      am5.Container.new(root, {
        width: am5.percent(100),
        height: am5.percent(100),
        layout: root.verticalLayout
      })
    );

    // Create treemap - exactly like example
    const series = container.children.push(
      am5hierarchy.Treemap.new(root, {
        sort: "descending",
        singleBranchOnly: false,
        downDepth: 1,
        upDepth: 0,
        initialDepth: 1,
        valueField: "value",
        categoryField: "name",
        childDataField: "children",
        nodePaddingOuter: 0,
        nodePaddingInner: 0
      })
    );

    series.nodes.template.setPrivate("trustBounds", true);
    series.get("colors").set("step", 1);

    // Rectangles
    series.rectangles.template.setAll({
      strokeWidth: 2,
      stroke: am5.color(0x1A1F2C),
      tooltipText: "[bold]{name}[/]\n{value} возражений\nБалл: {score}%"
    });

    // Click events
    series.rectangles.template.events.on("click", (ev) => {
      const ctx = ev.target.dataItem?.dataContext;
      if (ctx?.categoryName) {
        handleCategoryClick(ctx.categoryName);
      } else if (ctx?.operatorName) {
        handleOperatorClick(ctx.operatorName, ctx.operatorId);
      }
    });

    series.rectangles.template.set("cursorOverStyle", "pointer");

    // Semi-transparent labels with percentage
    series.labels.template.setAll({
      fontSize: 20,
      fontWeight: "700",
      fontFamily: "Inter, system-ui, sans-serif",
      fill: am5.color(0x000000),
      fillOpacity: 0.2,
      text: "{category}\n{percent}%",
      textAlign: "center",
      oversizedBehavior: "hide",
      minScale: 0.4
    });


    // Set data
    series.data.setAll([{
      name: "Root",
      children: chartData
    }]);
    series.set("selectedDataItem", series.dataItems[0]);

    // Add icons after chart renders
    setTimeout(() => {
      series.nodes.each((node) => {
        const dataItem = node.dataItem;
        const ctx = dataItem?.dataContext;

        if (!ctx?.iconUrl || dataItem?.get("depth") !== 1) return;

        const icon = am5.Picture.new(root, {
          src: ctx.iconUrl,
          width: 55,
          height: 55,
          x: am5.percent(50),
          y: am5.percent(50),
          centerX: am5.percent(50),
          centerY: am5.percent(50),
          opacity: 0.08
        });

        // Add icon and move to back (behind label)
        node.children.unshift(icon);
      });
    }, 500);

    return () => {
      rootRef.current?.dispose();
    };
  }, [loading, categoryData, operatorData, selectedCategory, getCategoryName, handleCategoryClick, handleOperatorClick]);

  const containerStyle = {
    width: '100%',
    padding: '20px',
    borderRadius: '25px',
    background: 'linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)',
    boxShadow: '-1px 1px 2px 0 #283044 inset, 0 4px 40px 0 rgba(0, 0, 0, 0.25)',
    backdropFilter: 'blur(7.5px)',
    marginBottom: '20px'
  };

  if (loading) {
    return (
      <div style={containerStyle}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '280px' }}>
          <div className="spinner-border spinner-border-sm text-primary" role="status" />
        </div>
      </div>
    );
  }

  if (!categoryData?.categories?.length) {
    return (
      <div style={containerStyle}>
        <div style={{ textAlign: 'center', padding: '40px', color: 'rgba(255,255,255,0.5)' }}>
          Нет данных
        </div>
      </div>
    );
  }

  return (
    <div style={containerStyle}>
      {/* Header */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: '16px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          {selectedCategory && (
            <button
              onClick={handleBack}
              style={{
                background: 'rgba(255,255,255,0.08)',
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: '10px',
                width: '32px',
                height: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                color: '#fff',
                fontSize: '16px'
              }}
            >
              ←
            </button>
          )}
          <span style={{ fontSize: '16px', fontWeight: 500, color: '#FFFFFF' }}>
            {selectedCategory ? `Операторы: ${selectedCategory}` : "Анализ возражений"}
          </span>
        </div>
        <div style={{ display: 'flex', gap: '16px', fontSize: '13px', color: 'rgba(255,255,255,0.5)' }}>
          <span>Всего: <strong style={{ color: '#BEFF1D' }}>{categoryData.total_objections}</strong></span>
          <span>Звонков: <strong style={{ color: '#FFFFFF' }}>{categoryData.total_calls_with_objections}</strong></span>
        </div>
      </div>

      {/* Chart */}
      <div
        ref={chartRef}
        style={{
          width: '100%',
          height: '280px',
          borderRadius: '12px',
          overflow: 'hidden'
        }}
      />
    </div>
  );
};

export default ObjectionsTreeMap;
