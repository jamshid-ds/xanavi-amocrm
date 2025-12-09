import React from "react";
import IconifyIcon from "@/components/wrapper/IconifyIcon";

const InlinedSvgIcon = ({ icon, style, fontSize }) => {
    // Стиль для иконки в углу (mdi:arrow-top-right)
    if (icon === "arrow-top-right") {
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
    if (icon === "arrow-up") {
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
    if (icon === "arrow-down") {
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

/**
 * Новый компонент карточки статистики с кастомным дизайном.
 * @param {object} props
 * @param {'total_score' | 'default'} props.cardType - Тип карты для стилизации (светлая или темная).
 * @param {string} props.title - Верхний заголовок (н.п. "Общий балл").
 * @param {string} props.subtitle - Подзаголовок (н.п. "Среднее").
 * @param {string | number} props.value - Большое значение (н.п. "31.2" или "15").
 * @param {number} props.trend - Значение тренда в процентах (н.п. 50 или -3).
 * @param {string} props.iconSrc - Путь к иконке (импортированный ресурс, н.п. import starIcon from '...').
 * @param {string} props.iconName - Iconify icon name (н.п. "solar:hand-shake-bold").
 * @param {string} props.iconColor - Icon color (н.п. "#00AA56").
 */
const NewStatCard = ({
    cardType,
    title,
    subtitle,
    value,
    trend,
    iconSrc,
    iconName,
    iconColor,
    onCornerIconClick,
}) => {
    const isTotalScore = cardType === "total_score";
    const scale = 0.7;

    const trendValue = parseFloat(trend) || 0;
    const isPositive = trendValue >= 0;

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
            return { background: "#16EE9D", color: "#FFF" }; // 51%+ (зеленый)
        }

        // По умолчанию (включая 0)
        return { background: "#16EE9D", color: "#FFF" };
    };

    // --- Динамические стили ---

    // 1. Стили Карточки
    const cardStyle = {
        width: `${322.913 * scale}px`, // 322.913px
        height: `${300.636 * scale}px`, // 300.636px
        flexShrink: 0,
        borderRadius: `${50 * scale}px`, // 50px
        padding: `${25 * scale}px`, // 25px
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-evenly",
        fontFamily: "var(--font-family-base)",
        position: "relative",
        boxSizing: "border-box",
        ...(isTotalScore
            ? {
                // ... (стили светлой темы)
                background:
                    "linear-gradient(167deg, #BEFF1D -31.63%, rgba(190, 255, 29, 0.81) 96.75%)",
                boxShadow: `-${1 * scale}px ${1 * scale}px ${2 * scale}px 0 #376110 inset, 0 ${4 * scale}px ${40 * scale}px 0 rgba(1, 28, 1, 0.70)`, // -1px 1px 2px 0 ... 0 4px 40px 0
                backdropFilter: `blur(${7.5 * scale}px)`, // 7.5px
                color: "#030304",
            }
            : {
                // ... (стили темной темы)
                background:
                    "linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)",
                boxShadow: `-${1 * scale}px ${1 * scale}px ${2 * scale}px 0 #283044 inset, 0 ${4 * scale}px ${40 * scale}px 0 rgba(0, 0, 0, 0.25)`, // -1px 1px 2px 0 ... 0 4px 40px 0
                backdropFilter: `blur(${7.5 * scale}px)`, // 7.5px
                color: "#FFFFFF",
            }),
    };

    // 2. Стили Заголовка
    const headerIconStyle = {
        width: `${44 * scale}px`, // 44px
        height: `${45 * scale}px`, // 45px
        flexShrink: 0,
    };

    const titleStyle = {
        fontSize: `${25 * scale}px`, // 12.5px - consistent with all cards
        fontFamily: "var(--font-family-base)",
        fontWeight: 300,
        lineHeight: `${30 * scale}px`, // 15px
        color: isTotalScore ? "#030304" : "#FFFFFF",
        wordBreak: "break-word",
    };

    const subtitleStyle = {
        fontSize: `${15 * scale}px`, // 15px
        fontFamily: "var(--font-family-base)",
        fontWeight: 300,
        lineHeight: `${25 * scale}px`, // 25px
        color: isTotalScore ? "#030304" : "#FFFFFF",
        opacity: 0.8,
    };

    // 3. Иконка в углу
    const cornerIconStyle = {
        width: `${61 * scale}px`, // 61px
        height: `${61 * scale}px`, // 61px
        flexShrink: 0,
        borderRadius: "50%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: isTotalScore
            ? "rgba(0, 0, 0, 0.25)"
            : "rgba(0, 0, 0, 0.81)",
        color: isTotalScore ? "#020304" : "#3D4559",
        position: "absolute",
        top: `${15 * scale}px`, // 15px
        right: `${15 * scale}px`, // 15px
        cursor: "pointer",
    };

    // 4. Большое значение
    const valueString = String(value);
    const isLongValue = valueString.length > 5;

    const valueStyle = {
        fontSize: `${45 * scale}px`, // 50px
        lineHeight: `${45 * scale}px`, // 50px
        fontFamily: "var(--font-family-base)",
        fontWeight: 300,
        color: isTotalScore ? "#000" : "#FFFFFF",
        wordBreak: "break-word",
    };

    // 5. Бейдж с процентами
    const badgeStyle = {
        display: "flex",
        width: `${100 * scale}px`, // 81px
        padding: `${1 * scale}px ${9 * scale}px ${2 * scale}px ${7.807 * scale}px`, // 1px 9px 2px 7.807px
        justifyContent: "center",
        alignItems: "center",
        gap: `${6.53 * scale}px`, // 6.53px
        borderRadius: `${50 * scale}px`, // 50px
        flexShrink: 0,
        ...getBadgeColor(),
    };

    const badgeIconStyle = {
        width: `${13.663 * scale}px`, // 13.663px
        height: `${8.438 * scale}px`, // 8.438px
        flexShrink: 0,
        color: "inherit",
    };

    const badgeTextStyle = {
        fontSize: `${18 * scale}px`, // 18px
        fontFamily: "var(--font-family-base)",
        fontWeight: 300,
        color: "inherit",
    };

    return (
        <div style={cardStyle}>
            {/* --- Верхняя часть --- */}
            <div
                style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: `${12 * scale}px`, // 12px
                }}
            >
                {iconName ? (
                    <div
                        style={{
                            width: `${44 * scale}px`, // 44px
                            height: `${45 * scale}px`, // 45px
                            borderRadius: `${8 * scale}px`, // 8px
                            background:
                                iconColor ||
                                (isTotalScore ? "#BEFF1D" : "rgba(255, 255, 255, 0.1)"),
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                        }}
                    >
                        <IconifyIcon
                            icon={iconName}
                            width={28 * scale} // 28
                            height={28 * scale} // 28
                            style={{ color: "#FFFFFF" }}
                        />
                    </div>
                ) : iconSrc ? (
                    <img
                        src={iconSrc}
                        alt="icon"
                        style={headerIconStyle}
                        onError={(e) => {
                            e.target.style.display = "none";
                        }}
                    />
                ) : null}

                <div style={{ flex: 1, minWidth: 0, marginRight: `${55 * scale}px` }}> {/* 55px */}
                    <div style={titleStyle}>{title}</div>
                    <div style={subtitleStyle}>{subtitle}</div>
                </div>

                <div style={cornerIconStyle} onClick={onCornerIconClick}>
                    <InlinedSvgIcon icon="arrow-top-right" fontSize={`${30 * scale}px`} /> {/* 30px */}
                </div>
            </div>

            {/* --- Нижняя часть --- */}
            <div
                style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-end",
                    gap: `${12 * scale}px`, // 12px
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
