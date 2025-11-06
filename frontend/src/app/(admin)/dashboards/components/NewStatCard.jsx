import React from "react";

const InlinedSvgIcon = ({ icon, style, fontSize }) => {
    // Стиль для иконки в углу (mdi:arrow-top-right)
    if (icon === 'arrow-top-right') {
        return (
            <svg
                width={fontSize || "30px"}
                height={fontSize || "30px"}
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
        );
    }

    // Стиль для стрелки вверх (upIcon)
    if (icon === 'arrow-up') {
        return (
            <svg
                width="13.663px"
                height="8.438px"
                viewBox="0 0 14 9"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                style={style}
            >
                <path d="M7 0.5L0 8.5H14L7 0.5Z" fill="currentColor" />
            </svg>
        );
    }

    // Стиль для стрелки вниз (downIcon)
    if (icon === 'arrow-down') {
        return (
            <svg
                width="13.663px"
                height="8.438px"
                viewBox="0 0 14 9"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                style={style}
            >
                <path d="M7 8.5L0 0.5H14L7 8.5Z" fill="currentColor" />
            </svg>
        );
    }

    return null;
};

const getBadgeColor = () => {
        if (isTotalScore) {
            return { background: "#FFF", color: "#020204" }; // Для 'total_score'
        }

        if (!isPositive) {
            return { background: "#E53935", color: "#FFF" }; // Отрицательный (красный)
        }

        // Положительные значения
        if (trendValue >= 1 && trendValue <= 20) {
            return { background: "#FFA500", color: "#000" }; // 1-20% (оранжевый)
        }
        if (trendValue >= 21 && trendValue <= 50) {
            return { background: "#FFEB3B", color: "#000" }; // 21-50% (желтый)
        }
        if (trendValue >= 51) {
            return { background: "#4CAF50", color: "#FFF" }; // 51%+ (зеленый)
        }
        
        // По умолчанию (включая 0)
        return { background: "#4CAF50", color: "#FFF" };
    };


/**
 * Новый компонент карточки статистики с кастомным дизайном.
 * @param {object} props
 * @param {'total_score' | 'default'} props.cardType - Тип карты для стилизации (светлая или темная).
 * @param {string} props.title - Верхний заголовок (н.п. "Общий балл").
 * @param {string} props.subtitle - Подзаголовок (н.п. "Среднее").
 * @param {string | number} props.value - Большое значение (н.п. "31.2" или "15").
 * @param {number} props.trend - Значение тренда в процентах (н.п. 50 или -3).
 * @param {string} props.iconSrc - Путь к иконке (импортированный ресурс, н.п. import starIcon from '...').
 */
const NewStatCard = ({ cardType, title, subtitle, value, trend, iconSrc }) => {
    const isTotalScore = cardType === "total_score";

    const trendValue = parseFloat(trend) || 0;
    const isPositive = trendValue >= 0;

    // --- Динамические стили ---

    // 1. Стили Карточки
    const cardStyle = {
        width: "322.913px",
        height: "300.636px",
        flexShrink: 0,
        borderRadius: "50px",
        padding: "25px",
        display: "flex",
        flexDirection: "column",
        // ❗️ ИЗМЕНЕНИЕ: Убираем пустоту, сближая блоки
        justifyContent: "space-evenly", 
        fontFamily: "Stolzl, sans-serif",
        position: "relative", // Для абсолютного позиционирования иконки
        boxSizing: "border-box", // Убедимся, что padding включен в размеры
        ...(isTotalScore
            ? {
                // ... (стили светлой темы)
                background:
                    "linear-gradient(167deg, #BEFF1D -31.63%, rgba(190, 255, 29, 0.81) 96.75%)",
                boxShadow:
                    "-1px 1px 2px 0 #376110 inset, 0 4px 40px 0 rgba(1, 28, 1, 0.70)",
                backdropFilter: "blur(7.5px)",
                color: "#030304",
            }
            : {
                // ... (стили темной темы)
                background: "#23232A",
                boxShadow: "0 4px 40px 0 rgba(0, 0, 0, 0.5)",
                color: "#FFFFFF",
            }),
    };

    // 2. Стили Заголовка
    const headerIconStyle = {
        width: "44px",
        height: "45px",
        flexShrink: 0, // ВАЖНО: Иконка не должна сжиматься
    };

    const titleStyle = {
        fontSize: "20px",
        fontFamily: "Stolzl",
        fontWeight: 300,
        lineHeight: "25px",
        color: isTotalScore ? "#030304" : "#FFFFFF",
        wordBreak: "break-word", // Для переноса длинных слов
    };

    const subtitleStyle = {
        fontSize: "15px",
        fontFamily: "Stolzl",
        fontWeight: 300,
        lineHeight: "25px",
        color: isTotalScore ? "#030304" : "#FFFFFF",
        opacity: 0.8,
    };

    // 3. Иконка в углу
    const cornerIconStyle = {
        width: "61px",
        height: "61px",
        flexShrink: 0,
        borderRadius: "50%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: isTotalScore
            ? "rgba(0, 0, 0, 0.1)"
            : "rgba(255, 255, 255, 0.1)",
        color: isTotalScore ? "#030304" : "#FFFFFF",
        position: "absolute",
        top: "15px",        // Ближе к краю (соотв. padding)
        right: "15px",      // Ближе к краю (соотв. padding)
    };

    // 4. ❗️ Большое значение (ИЗМЕНЕНЫ СТИЛИ)
    const valueString = String(value);
    // ❗️ ИЗМЕНЕНИЕ: 6+ символов считаются длинными (н.п. "273.5M")
    const isLongValue = valueString.length > 5; 
    
    const valueStyle = {
        // ❗️ ИЗМЕНЕНИЕ: Уменьшен шрифт для длинных значений
        fontSize: "50px", 
        lineHeight: "50px",
        fontFamily: "Stolzl",
        fontWeight: 300,
        color: isTotalScore ? "#000" : "#FFFFFF",
        // ❗️ ИЗМЕНЕНИЕ: Убрано обрезание, разрешен перенос
        wordBreak: "break-word", 
    };

    // 5. Бейдж с процентами
    const badgeStyle = {
        display: "flex",
        width: "81px",
        padding: "1px 9px 2px 7.807px",
        justifyContent: "center",
        alignItems: "center",
        gap: "6.53px",
        borderRadius: "50px",
        flexShrink: 0, // Не сжимать бейдж
        ...getBadgeColor(),
    };

    const badgeIconStyle = {
        width: "13.663px",
        height: "8.438px",
        flexShrink: 0,
        color: "inherit",
    };

    // ❗️ ИЗМЕНЕНИЕ: Убран lineHeight для лучшего выравнивания
    const badgeTextStyle = {
        fontSize: "18px",
        fontFamily: "Stolzl",
        fontWeight: 300,
        color: "inherit",
    };

    return (
        <div style={cardStyle}>
            {/* --- Верхняя часть --- */}
            <div
                style={{
                    display: "flex",
                    alignItems: "flex-start", // Выравнивание по верху
                    gap: "12px",
                }}
            >
                <img 
                    src={iconSrc} 
                    alt="icon" 
                    style={headerIconStyle} 
                    onError={(e) => { 
                        e.target.style.display = 'none'; 
                    }}
                />
                
                {/* ❗️ ИЗМЕНЕНИЕ: Добавлен отступ справа, чтобы текст не "наезжал" на иконку */}
                <div style={{ flex: 1, minWidth: 0, marginRight: "55px" }}> 
                    <div style={titleStyle}>{title}</div>
                    <div style={subtitleStyle}>{subtitle}</div>
                </div>

                <div style={cornerIconStyle}>
                    <InlinedSvgIcon icon="arrow-top-right" fontSize="30px" />
                </div>
            </div>

            {/* --- ❗️ Нижняя часть (ИЗМЕНЕНЫ СТИЛИ) --- */}
            <div
                style={{
                    display: "flex",
                    justifyContent: "space-between",
                    // ❗️ ИЗМЕНЕНИЕ: Выравнивание по низу
                    alignItems: "flex-end",      
                    gap: "12px",                 
                }}
            >
                <div style={valueStyle}>{value}</div>

                {/* Показываем бейдж, только если есть тренд */}
                {trend !== null && trend !== undefined && (
                    <div style={badgeStyle}>
                        <InlinedSvgIcon
                            icon={isPositive ? "arrow-up" : "arrow-down"}
                            style={badgeIconStyle}
                        />
                        <span style={badgeTextStyle}>{Math.abs(trendValue)}%</span>
                    </div>
                )}
            </div>
        </div>
    );
};
export default NewStatCard;