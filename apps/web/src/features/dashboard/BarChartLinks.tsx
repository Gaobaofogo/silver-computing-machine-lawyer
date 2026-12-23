import React from 'react';
import { useHref, useLinkClickHandler } from 'react-router-dom';
import { Bar, BarChart, LabelList, ResponsiveContainer, XAxis, YAxis, type BarShapeProps } from 'recharts';

/** Uma barra: rótulo do eixo, valor, destino (já com `useOfficeLink`) e o nome acessível do link. */
export interface BarLinkItem {
  label: string;
  value: number;
  to: string;
  ariaLabel: string;
}

const ROW_HEIGHT = 32;
const LABEL_WIDTH = 120;
/** Largura antes da primeira medição (e no jsdom, que não mede). */
const INITIAL_WIDTH = 480;

/**
 * Barra que é um link de verdade (`<a>` do SVG): navega pelo router, abre em
 * nova aba e funciona por teclado e leitor de tela. A área clicável é a faixa
 * inteira da linha (ou da coluna), então barras com zero também são alcançáveis.
 */
const BarLink: React.FC<{ item: BarLinkItem; bar: BarShapeProps }> = ({ item, bar }) => {
  const href = useHref(item.to);
  const onClick = useLinkClickHandler<HTMLAnchorElement>(item.to);
  const track = bar.background ?? bar;
  return (
    <a href={href} onClick={onClick} aria-label={item.ariaLabel} className="group cursor-pointer focus:outline-none">
      <rect x={track.x ?? 0} y={track.y ?? 0} width={track.width ?? 0} height={track.height ?? 0} className="fill-primary/0 group-hover:fill-primary/5 group-focus-visible:fill-primary/10" />
      <rect x={bar.x ?? 0} y={bar.y ?? 0} width={Math.max(0, bar.width ?? 0)} height={bar.height ?? 0} rx={3} className="fill-primary" />
    </a>
  );
};

// O Recharts pinta eixos e rótulos com cores fixas (estilo inline); estes
// desenham o texto com as cores do tema.
type Num = number | string | undefined;
type TickProps = { x?: Num; y?: Num; payload?: { value?: unknown } };
type ValueLabelProps = { x?: Num; y?: Num; width?: Num; height?: Num; value?: unknown };

/** Rótulo da categoria à esquerda da barra (barras horizontais). */
const AxisLabel = ({ x, y, payload }: TickProps) => (
  <text x={x} y={y} dx={-8} dy="0.35em" textAnchor="end" className="fill-text text-sm">
    {String(payload?.value ?? '')}
  </text>
);

/** Rótulo da categoria embaixo da coluna (colunas). */
const ColumnAxisLabel = ({ x, y, payload }: TickProps) => (
  <text x={x} y={y} dy="1em" textAnchor="middle" className="fill-text text-xs">
    {String(payload?.value ?? '')}
  </text>
);

/** Valor ao lado da barra. */
const ValueLabel = ({ x, y, width, height, value }: ValueLabelProps) => (
  <text x={Number(x) + Number(width) + 6} y={Number(y) + Number(height) / 2} dy="0.35em" className="fill-text text-sm font-semibold">
    {String(value ?? '')}
  </text>
);

/** Valor acima da coluna. */
const ColumnValueLabel = ({ x, y, width, value }: ValueLabelProps) => (
  <text x={Number(x) + Number(width) / 2} y={Number(y) - 6} textAnchor="middle" className="fill-text text-sm font-semibold">
    {String(value ?? '')}
  </text>
);

/** A faixa da linha (área clicável) é desenhada pelo `BarLink`, não pelo Recharts. */
const NoBackground = () => null;

const COLUMN_CHART_HEIGHT = 220;

/**
 * Gráfico de barras do Dashboard, horizontais (padrão) ou em colunas
 * (`columns`): uma cor só (a primária do tema), o valor escrito junto de cada
 * barra e cada barra um link para a lista filtrada. Só cores do tema, por
 * classes do Tailwind.
 */
export const BarChartLinks: React.FC<{ items: BarLinkItem[]; columns?: boolean }> = ({ items, columns = false }) => {
  const height = columns ? COLUMN_CHART_HEIGHT : items.length * ROW_HEIGHT + 8;
  const bar = (
    <Bar
      dataKey="value"
      isAnimationActive={false}
      background={NoBackground}
      shape={(shape: BarShapeProps) => <BarLink item={items[shape.index]} bar={shape} />}
    >
      <LabelList dataKey="value" content={columns ? ColumnValueLabel : ValueLabel} />
    </Bar>
  );
  return (
    <ResponsiveContainer width="100%" height={height} initialDimension={{ width: INITIAL_WIDTH, height }}>
      {columns ? (
        <BarChart data={items} margin={{ top: 24, right: 8, bottom: 4, left: 8 }} barCategoryGap={4}>
          <XAxis
            type="category"
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={ColumnAxisLabel}
            minTickGap={4}
          />
          <YAxis type="number" dataKey="value" hide allowDecimals={false} />
          {bar}
        </BarChart>
      ) : (
        <BarChart data={items} layout="vertical" margin={{ top: 4, right: 32, bottom: 4, left: 0 }} barCategoryGap={6}>
          <XAxis type="number" dataKey="value" hide allowDecimals={false} />
          <YAxis
            type="category"
            dataKey="label"
            width={LABEL_WIDTH}
            axisLine={false}
            tickLine={false}
            tick={AxisLabel}
          />
          {bar}
        </BarChart>
      )}
    </ResponsiveContainer>
  );
};
