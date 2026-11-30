import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { AppError } from '../errors.js';
import { filtrarAcademico } from './filtrosAcademicos.js';
import { toCsv } from './csv.js';

export async function consultarDatosReporte(db, filtros = {}) {
  const { where, params } = filtrarAcademico(filtros);
  const filas = await db.all(`
    SELECT
      m.id AS matricula_id,
      per.nombre AS periodo,
      p.nombre AS programa,
      g.codigo AS grupo,
      e.id AS estudiante_id,
      e.nombres || ' ' || e.apellidos AS estudiante,
      e.genero,
      e.barrio_zona,
      e.ciudad_origen,
      m.estado AS estado_matricula,
      COALESCE(ev.nivel, 'Sin evaluar') AS nivel_desempeno
    FROM matriculas m
    JOIN periodos per ON per.id = m.periodo_id
    JOIN grupos g ON g.id = m.grupo_id
    JOIN programas p ON p.id = g.programa_id
    JOIN estudiantes e ON e.id = m.estudiante_id
    LEFT JOIN evaluaciones ev ON ev.matricula_id = m.id
    WHERE ${where}
    ORDER BY per.nombre DESC, p.nombre ASC, e.apellidos ASC, m.id ASC LIMIT 1001
  `, ...params);

  if (filas.length > 1000) throw new AppError(422, 'Reduzca el alcance del reporte a 1000 matrículas');
  const participantesUnicos = new Set(filas.map((f) => f.estudiante_id)).size;

  return {
    resumen: {
      totalRegistros: filas.length,
      participantesUnicos
    },
    filas
  };
}

const columnas = [
  ['matricula_id', 'Matrícula', 12], ['periodo', 'Periodo', 16], ['programa', 'Programa', 30],
  ['grupo', 'Grupo', 22], ['estudiante', 'Estudiante', 32], ['genero', 'Género', 20],
  ['barrio_zona', 'Barrio o zona', 24], ['ciudad_origen', 'Ciudad de origen', 24],
  ['estado_matricula', 'Estado', 16], ['nivel_desempeno', 'Desempeño', 18]
];

export function generarCSV(filas) {
  return toCsv(columnas.map(([key, label]) => ({ clave: key, titulo: label })), filas);
}

export async function generarXLSX({ resumen, filas }) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Reporte GEA', { views: [{ state: 'frozen', ySplit: 4 }] });
  ws.columns = columnas.map(([key, , width]) => ({ key, width }));
  ws.mergeCells('A1:J1');
  ws.getCell('A1').value = 'Centro Cultural Lucy Tejada · Reporte académico GEA';
  ws.getRow(1).font = { bold: true, size: 16 };
  ws.addRow(['Matrículas', resumen.totalRegistros, 'Participantes únicos', resumen.participantesUnicos]);
  ws.addRow([]);
  const encabezado = ws.addRow(columnas.map(([, label]) => label));
  encabezado.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  encabezado.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF213E57' } };
  for (const fila of filas) ws.addRow(fila);
  ws.autoFilter = 'A4:J4';
  return wb.xlsx.writeBuffer();
}

export function generarPDF({ resumen, filas }) {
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
      const detalle = columnas.slice(1).map(([key, label]) => label + ': ' + fila[key]).join('  ·  ');
      doc.font('Helvetica').fontSize(9);
      if (doc.y + doc.heightOfString(detalle) + 32 > doc.page.height - doc.page.margins.bottom) doc.addPage();
      doc.font('Helvetica-Bold').fontSize(10).text('Matrícula ' + fila.matricula_id);
      doc.font('Helvetica').fontSize(9).text(detalle).moveDown(0.6);
    }
    doc.end();
  });
}
