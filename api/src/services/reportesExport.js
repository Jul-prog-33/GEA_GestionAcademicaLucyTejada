import { consultarIndicadores } from './indicadores.js';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { AppError } from '../errors.js';
import { filtrarAcademico } from './filtrosAcademicos.js';
import { toCsv } from './csv.js';

const etiquetasPanel = {
  matricula: 'Matrículas', distribucionGeografica: 'Distribución geográfica', asistencia: 'Asistencia',
  asistenciaMensual: 'Asistencia por mes', desempeno: 'Desempeño', programas: 'Programas', permanencia: 'Permanencia'
};
const etiquetasIndicador = {
  total_matriculas: 'Matrículas registradas', participantes_unicos: 'Participantes únicos', activas: 'Matrículas activas',
  barrio_zona: 'Barrio o zona', ciudad_origen: 'Ciudad de origen', ausentes: 'Ausencias', presentes: 'Presentes',
  total_registros: 'Registros de asistencia', porcentaje_asistencia: 'Asistencia', evaluaciones_registradas: 'Evaluaciones registradas',
  mes: 'Mes',
  promedio_puntaje: 'Promedio de desempeño', nivel_alto: 'Nivel alto', nivel_intermedio: 'Nivel intermedio', nivel_bajo: 'Nivel bajo',
  codigo: 'Código del programa', nombre: 'Programa', total_grupos: 'Grupos', cupos_totales: 'Cupos disponibles',
  matriculas_activas_filtradas: 'Matrículas activas', cupos_ocupados: 'Cupos ocupados', total: 'Total de matrículas',
  permanecen: 'Continúan', retirados: 'Retirados', perdida_cupo: 'Pérdida de cupo', tasa_permanencia: 'Permanencia'
};
function detalleIndicadores(row) {
  return Object.entries(row).filter(([clave]) => clave !== 'id').map(([clave, valor]) => {
    const etiqueta = etiquetasIndicador[clave] ?? clave.replaceAll('_', ' ');
    const numero = typeof valor === 'number' ? valor.toLocaleString('es-CO', { maximumFractionDigits: 2 }) : (valor ?? 'Sin datos');
    const porcentaje = ['porcentaje_asistencia', 'tasa_permanencia'].includes(clave);
    return etiqueta + ': ' + numero + (porcentaje ? ' %' : '');
  }).join(' · ');
}

export async function consultarDatosReporte(db, filtros = {}, tipo = 'detallado') {
  if (tipo === 'agregado') {
    const paneles=await consultarIndicadores(db,filtros);
    const filas=Object.entries(paneles).flatMap(([panel,datos]) => (Array.isArray(datos)?datos:[datos])
      .map(row => ({ panel: etiquetasPanel[panel] ?? panel, indicadores: detalleIndicadores(row) })));
    if (filas.length>1000) throw new AppError(422,'Reduzca el alcance del reporte');
    return { tipo, resumen:{ totalRegistros:paneles.matricula.total_matriculas,
      participantesUnicos:paneles.matricula.participantes_unicos },filas,paneles };
  }
  if (tipo !== 'detallado') throw new AppError(403,'Tipo de reporte no autorizado');
  const { where, params } = filtrarAcademico(filtros);
  const filas = await db.all(`
    SELECT
      m.id AS matricula_id,
      per.nombre AS periodo,
      p.nombre AS programa,
      g.codigo AS grupo,
      m.participante AS estudiante_id,
      m.estudiante,
      m.genero,
      m.barrio_zona,
      m.ciudad_origen,
      m.estado AS estado_matricula,
      COALESCE(m.nivel, 'Sin evaluar') AS nivel_desempeno,
      (CASE WHEN m.id < 0 THEN COALESCE(m.presentes, 0) ELSE COALESCE(asistencia.presentes, 0) END)::int AS asistencias,
      (CASE WHEN m.id < 0 THEN COALESCE(m.ausentes, 0) ELSE COALESCE(asistencia.ausentes, 0) END)::int AS ausencias,
      CASE WHEN (CASE WHEN m.id < 0 THEN COALESCE(m.presentes, 0) + COALESCE(m.ausentes, 0)
        ELSE COALESCE(asistencia.presentes, 0) + COALESCE(asistencia.ausentes, 0) END) = 0 THEN NULL
        ELSE round((CASE WHEN m.id < 0 THEN COALESCE(m.presentes, 0) ELSE COALESCE(asistencia.presentes, 0) END) * 100.0 /
          NULLIF(CASE WHEN m.id < 0 THEN COALESCE(m.presentes, 0) + COALESCE(m.ausentes, 0)
            ELSE COALESCE(asistencia.presentes, 0) + COALESCE(asistencia.ausentes, 0) END, 0), 2) END AS porcentaje_asistencia
    FROM matriculas_analiticas m
    JOIN periodos per ON per.id = m.periodo_id
    JOIN grupos g ON g.id = m.grupo_id
    JOIN programas p ON p.id = g.programa_id
    LEFT JOIN LATERAL (
      SELECT count(*) FILTER (WHERE a.estado = 'Presente') AS presentes,
        count(*) FILTER (WHERE a.estado = 'Ausente') AS ausentes
      FROM asistencias a JOIN sesiones s ON s.id = a.sesion_id
      WHERE a.estudiante_id::text = m.participante AND s.grupo_id = m.grupo_id
        AND s.estado = 'realizada'
    ) asistencia ON m.id > 0
    WHERE ${where}
    ORDER BY per.nombre DESC, p.nombre ASC, m.estudiante ASC, m.id ASC LIMIT 1001
  `, ...params);

  if (filas.length > 1000) throw new AppError(422, 'Reduzca el alcance del reporte a 1000 matrículas');
  const participantesUnicos = new Set(filas.map((f) => f.estudiante_id)).size;

  return {
    tipo,
    resumen: {
      totalRegistros: filas.length,
      participantesUnicos
    },
    filas
  };
}

const detalle = [
  ['matricula_id', 'Matrícula', 12], ['periodo', 'Periodo', 16], ['programa', 'Programa', 30],
  ['grupo', 'Grupo', 22], ['estudiante', 'Estudiante', 32], ['genero', 'Género', 20],
  ['barrio_zona', 'Barrio o zona', 24], ['ciudad_origen', 'Ciudad de origen', 24],
  ['estado_matricula', 'Estado', 16], ['nivel_desempeno', 'Desempeño', 18],
  ['asistencias', 'Asistencias', 14], ['ausencias', 'Ausencias', 14], ['porcentaje_asistencia', '% asistencia', 16]
];

const columnasReporte = tipo => tipo==='agregado' ? [['panel','Sección',28],['indicadores','Resumen',95]] : detalle;

export function generarCSV(filas,tipo) {
  const columnas=columnasReporte(tipo);
  return toCsv(columnas.map(([key, label]) => ({ clave: key, titulo: label })), filas);
}

export async function generarXLSX({ resumen, filas,tipo }) {
  const columnas=columnasReporte(tipo);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Reporte GEA', { views: [{ state: 'frozen', ySplit: 4 }] });
  ws.columns = columnas.map(([key, , width]) => ({ key, width }));
  ws.mergeCells(1,1,1,columnas.length);
  ws.getCell('A1').value = 'Centro Cultural Lucy Tejada · Reporte académico GEA';
  ws.getRow(1).font = { bold: true, size: 16 };
  ws.addRow(['Matrículas', resumen.totalRegistros, 'Participantes únicos', resumen.participantesUnicos]);
  ws.addRow([]);
  const encabezado = ws.addRow(columnas.map(([, label]) => label));
  encabezado.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  encabezado.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF213E57' } };
  for (const fila of filas) ws.addRow(fila);
  ws.autoFilter = { from:{row:4,column:1},to:{row:4,column:columnas.length} };
  return wb.xlsx.writeBuffer();
}

export function generarPDF({ resumen, filas,tipo }) {
  const columnas=columnasReporte(tipo);
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 38, size: 'A4', info: { Title: 'Reporte académico GEA' } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    const encabezado = () => {
      doc.fillColor('#213e57').font('Helvetica-Bold').fontSize(17).text('Reporte académico GEA');
      doc.fillColor('#374151').font('Helvetica').fontSize(10).text('Centro Cultural Lucy Tejada');
      doc.moveDown();
    };
    doc.on('pageAdded', encabezado);
    encabezado();
    doc.text('Matrículas: ' + resumen.totalRegistros + '  ·  Participantes únicos: ' + resumen.participantesUnicos);
    doc.moveDown();
    for (const fila of filas) {
      const detalle = columnas.slice(1).map(([key, label]) => label + ': ' + (fila[key] ?? '')).join('  ·  ');
      doc.font('Helvetica').fontSize(9);
      if (doc.y + doc.heightOfString(detalle) + 32 > doc.page.height - doc.page.margins.bottom) doc.addPage();
      doc.font('Helvetica-Bold').fontSize(10).text(tipo==='agregado' ? fila.panel : 'Matrícula ' + fila.matricula_id);
      doc.font('Helvetica').fontSize(9).text(detalle).moveDown(0.6);
    }
    doc.end();
  });
}
