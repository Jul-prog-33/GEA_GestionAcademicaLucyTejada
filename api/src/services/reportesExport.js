import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

export async function consultarDatosReporte(db, filtros = {}) {
  const where = ['1=1'];
  const params = [];

  if (filtros.periodoId) {
    params.push(Number(filtros.periodoId));
    where.push('m.periodo_id = $' + params.length);
  }
  if (filtros.programaId) {
    params.push(Number(filtros.programaId));
    where.push('g.programa_id = $' + params.length);
  }
  if (filtros.genero) {
    params.push(filtros.genero);
    where.push('e.genero = $' + params.length);
  }
  if (filtros.barrioZona) {
    params.push(filtros.barrioZona);
    where.push('e.barrio_zona = $' + params.length);
  }

  const filas = await db.all(`
    SELECT
      m.id AS matricula_id,
      per.nombre AS periodo,
      p.nombre AS programa,
      g.codigo AS grupo,
      e.id AS estudiante_id,
      e.numero_doc AS documento,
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
    WHERE ${where.join(' AND ')}
    ORDER BY per.nombre DESC, p.nombre ASC, e.apellidos ASC
  `, ...params);

  const participantesUnicos = new Set(filas.map((f) => f.estudiante_id)).size;

  return {
    resumen: {
      totalRegistros: filas.length,
      participantesUnicos
    },
    filas
  };
}

export function generarCSV(filas) {
  const headers = ['matricula_id', 'periodo', 'programa', 'grupo', 'documento', 'estudiante', 'genero', 'barrio_zona', 'ciudad_origen', 'estado_matricula', 'nivel_desempeno'];
  const escapar = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lineas = [headers.join(',')];
  for (const f of filas) {
    lineas.push(headers.map((h) => escapar(f[h])).join(','));
  }
  return lineas.join('\n');
}

export async function generarXLSX({ resumen, filas }) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Reporte GEA');

  ws.addRow(['Centro Cultural Lucy Tejada - Reporte de Educación Artística']);
  ws.addRow(['Total Matrículas', resumen.totalRegistros, 'Participantes Únicos', resumen.participantesUnicos]);
  ws.addRow([]);

  ws.columns = [
    { header: 'ID', key: 'matricula_id', width: 10 },
    { header: 'Periodo', key: 'periodo', width: 12 },
    { header: 'Programa', key: 'programa', width: 28 },
    { header: 'Grupo', key: 'grupo', width: 18 },
    { header: 'Documento', key: 'documento', width: 16 },
    { header: 'Estudiante', key: 'estudiante', width: 28 },
    { header: 'Género', key: 'genero', width: 14 },
    { header: 'Barrio/Zona', key: 'barrio_zona', width: 18 },
    { header: 'Estado', key: 'estado_matricula', width: 14 },
    { header: 'Desempeño', key: 'nivel_desempeno', width: 14 }
  ];

  ws.addRow(ws.columns.map((c) => c.header));
  for (const f of filas) {
    ws.addRow(ws.columns.map((c) => f[c.key]));
  }

  return wb.xlsx.writeBuffer();
}

export function generarPDF({ resumen, filas }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(15).text('Centro Cultural Lucy Tejada - Reporte GEA', { align: 'center' });
    doc.moveDown(0.5);
    doc.fontSize(10).text(`Total matrículas: ${resumen.totalRegistros}   |   Participantes únicos: ${resumen.participantesUnicos}`);
    doc.moveDown(1);

    for (const f of filas) {
      doc.fontSize(9).text(
        `${f.periodo} | ${f.programa} (${f.grupo}) | ${f.estudiante} (${f.documento}) | ${f.barrio_zona} | ${f.estado_matricula} | ${f.nivel_desempeno}`
      );
    }

    doc.end();
  });
}