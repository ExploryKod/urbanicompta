import { BarController, BarElement, CategoryScale, Chart, LinearScale, Tooltip } from 'chart.js';

/**
 * The product per inhabitant as pairs of bars, nominal beside purchasing power parity (Chart.js): the same graph for the dates of a city and for the cities at one date.
 * This module is loaded when one of the two is shown, so the library weighs nothing before.
 */

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip);

/** The two measures, in their order: a measure keeps its colour whatever is shown. */
export const MEASURES = Object.freeze([
  Object.freeze({ key: 'nominal', label: 'PIB/hab. nominal', color: '#257de0' }),
  Object.freeze({ key: 'ppp', label: 'PIB/hab. en PPA', color: '#f47230' }),
]);

const INK = 'rgba(0, 0, 0, 0.75)';
const FONT = 11;

/** The figure at the end of each bar, below it when it is under zero. Left to the bubble and the table where the bar is too thin to carry it. */
const barFigures = {
  id: 'barFigures',
  afterDatasetsDraw(chart, _args, { format, upright }) {
    const { ctx } = chart;
    ctx.save();
    ctx.font = `${FONT}px ${Chart.defaults.font.family}`;
    ctx.fillStyle = INK;
    chart.data.datasets.forEach((dataset, at) => {
      chart.getDatasetMeta(at).data.forEach((bar, index) => {
        const value = dataset.data[index];
        if (value === null) return;
        const text = format(value);
        const under = value < 0;
        if (upright) {
          if (ctx.measureText(text).width > bar.width + 4) return;
          ctx.textAlign = 'center';
          ctx.textBaseline = under ? 'top' : 'bottom';
          ctx.fillText(text, bar.x, bar.y + (under ? 4 : -4));
        } else {
          ctx.textAlign = under ? 'right' : 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(text, bar.x + (under ? -4 : 4), bar.y);
        }
      });
    });
    ctx.restore();
  },
};

let chart = null;

/**
 * @param {HTMLCanvasElement} canvas
 * @param {object} params
 * @param {Array<{ label: string | string[], nominal: number | null, ppp: number | null, own?: boolean }>} params.rows a missing figure has no bar; `own`: the player's city, told apart by its bold name
 * @param {boolean} params.upright columns side by side, or lines under one another where the width is short
 * @param {(value: number) => string} params.format
 */
export function drawProductChart(canvas, { rows, upright, format }) {
  chart?.destroy();
  const values = {
    beginAtZero: true,
    // Room for the figures at the end of the bars.
    grace: '12%',
    border: { display: false },
    ticks: { maxTicksLimit: 5, callback: (value) => format(value) },
    grid: { color: (line) => (line.tick.value === 0 ? 'rgba(0, 0, 0, 0.4)' : 'rgba(0, 0, 0, 0.06)') },
  };
  const names = {
    grid: { display: false },
    ticks: { autoSkip: false, maxRotation: 0, color: INK, font: ({ index }) => ({ weight: rows[index]?.own ? 'bold' : 'normal' }) },
  };
  chart = new Chart(canvas, {
    type: 'bar',
    plugins: [barFigures],
    data: {
      labels: rows.map(({ label }) => label),
      datasets: MEASURES.map(({ key, label, color }) => ({
        label,
        data: rows.map((row) => row[key]),
        backgroundColor: color,
        borderRadius: 4,
        maxBarThickness: upright ? 44 : 16,
        categoryPercentage: 0.8,
        barPercentage: 0.94,
      })),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      indexAxis: upright ? 'x' : 'y',
      interaction: { mode: 'index', axis: upright ? 'x' : 'y', intersect: false },
      scales: upright ? { x: names, y: values } : { x: values, y: names },
      plugins: {
        barFigures: { format, upright },
        tooltip: {
          callbacks: {
            title: ([item]) => [rows[item.dataIndex].label].flat().join(' '),
            label: (item) => `${item.dataset.label} : ${format(item.raw)}`,
          },
        },
      },
    },
  });
}
