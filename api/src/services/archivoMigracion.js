import { parse } from 'csv-parse/sync';
import ExcelJS from 'exceljs';
import yauzl from 'yauzl';
import { AppError } from '../errors.js';

const permitidos = new Set(['tipo_doc', 'numero_doc', 'nombres', 'apellidos', 'fecha_nacimiento', 'genero',
  'barrio_zona', 'ciudad_origen', 'grupo_codigo', 'estado', 'nivel', 'presentes', 'ausentes']);
const requeridos = ['tipo_doc', 'numero_doc', 'grupo_codigo', 'estado'];
const maxFilas = 500;
const maxDescarga = 8 * 1024 * 1024;

function abrirZip(buffer) {
  return new Promise((resolve, reject) => yauzl.fromBuffer(buffer, { lazyEntries: true }, (error, zip) =>
    error ? reject(error) : resolve(zip)));
}

async function limitarXlsx(buffer) {
  const zip = await abrirZip(buffer);
  try {
    if (zip.entryCount > 100) throw new AppError(413, 'El archivo XLSX supera los límites permitidos');
    let total = 0;
    for await (const entry of zip.eachEntry()) {
      total += entry.uncompressedSize;
      if (total > maxDescarga) throw new AppError(413, 'El archivo XLSX supera los límites permitidos');
      const stream = await new Promise((resolve, reject) => zip.openReadStream(entry, (error, result) =>
        error ? reject(error) : resolve(result)));
      for await (const _chunk of stream) {
        // Consuming each bounded stream verifies the sizes declared by the ZIP directory.
      }
    }
  } finally {
    zip.close();
  }
}

function validarCabecera(headers) {
  if (new Set(headers).size !== headers.length || !requeridos.every(campo => headers.includes(campo))) {
    throw new AppError(400, 'Cabecera inválida. Incluya tipo_doc, numero_doc, grupo_codigo y estado');
  }
}

function limpiar(valor) {
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  if (typeof valor === 'number' && Number.isFinite(valor)) return String(valor);
  if (typeof valor === 'string') return valor.trim();
  return valor === null || valor === undefined ? '' : '[VALOR_NO_ADMITIDO]';
}

export const seleccionarCampos = fila => Object.fromEntries(
  Object.keys(fila).filter(c => permitidos.has(c)).sort().map(c => [c, limpiar(fila[c]).slice(0, 1000)])
);

export async function leerArchivoMigracion(archivo, csv) {
  let registros;
  try {
    if (archivo?.originalname.toLowerCase().endsWith('.xlsx')) {
      await limitarXlsx(archivo.buffer);
      const libro = new ExcelJS.Workbook();
      await libro.xlsx.load(archivo.buffer);
      const hoja = libro.worksheets[0];
      if (libro.worksheets.length !== 1 || !hoja || hoja.rowCount > maxFilas + 1 || hoja.columnCount > 30) {
        throw new AppError(400, 'Se requiere una hoja con un máximo de 500 filas de datos y 30 columnas');
      }
      const headers = [];
      for (let i = 1; i <= hoja.columnCount; i++) headers.push(limpiar(hoja.getRow(1).getCell(i).value));
      validarCabecera(headers);
      registros = [];
      hoja.eachRow((row, i) => {
        if (i > 1) registros.push(Object.fromEntries(headers.map((campo, index) => [campo, row.getCell(index + 1).value])));
      });
    } else if (!archivo || archivo.originalname.toLowerCase().endsWith('.csv')) {
      registros = parse(archivo?.buffer ?? csv, {
        bom: true, columns: headers => { validarCabecera(headers); return headers; },
        max_record_size: 12000, skip_empty_lines: true, trim: true
      });
    } else {
      throw new AppError(400, 'El archivo debe ser CSV o XLSX');
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(400, 'No se pudo leer el archivo de migración');
  }
  if (registros.length < 1 || registros.length > maxFilas) throw new AppError(400, 'El archivo debe contener entre 1 y 500 filas de datos');
  return registros.map(seleccionarCampos);
}
