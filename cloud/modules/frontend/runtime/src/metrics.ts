/** Air-quality metrics shown across the dashboard (labels, units, accent). */
export const METRICS = [
    { key: "pm2_5", label: "PM2.5", unit: "µg/m³", color: "#f97316" },
    { key: "pm10", label: "PM10", unit: "µg/m³", color: "#eab308" },
    { key: "co2", label: "CO₂", unit: "ppm", color: "#22c55e" },
    { key: "temperature", label: "Temperature", unit: "°C", color: "#3b82f6" },
    { key: "humidity", label: "Humidity", unit: "%rH", color: "#06b6d4" },
] as const;

export type MetricKey = typeof METRICS[number]["key"];

export const CONTROLLER_COLORS = [
    "#3b82f6", "#f97316", "#22c55e", "#a855f7", "#ef4444", "#14b8a6", "#eab308",
];
