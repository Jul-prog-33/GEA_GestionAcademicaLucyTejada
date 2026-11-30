import { asynchronous } from '../middleware/asynchronous.js';
import express from 'express';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';
import { consultarDatosReporte, generarCSV, generarXLSX, generarPDF } from '../services/reportesExport.js';

const router = express.Router();

router.get('/', autenticar, autorizarRoles(ROLES.ADMINISTRATIVO, ROLES.DIRECCION), asynchronous(async (req, res) => {
  res.json(await consultarDatosReporte(db, req.query));
}));

router.get('/exportar/:formato', autenticar, autorizarRoles(ROLES.ADMINISTRATIVO, ROLES.DIRECCION), asynchronous(async (req, res, next) => {
  try {
    const { formato } = req.params;
    const datos = await consultarDatosReporte(db, req.query);

    if (formato === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="reporte-gea.csv"');
      return res.send(generarCSV(datos.filas));
    }

    if (formato === 'xlsx') {
      const buffer = await generarXLSX(datos);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="reporte-gea.xlsx"');
      return res.send(Buffer.from(buffer));
    }

    if (formato === 'pdf') {
      const buffer = await generarPDF(datos);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="reporte-gea.pdf"');
      return res.send(buffer);
    }

    return res.status(400).json({ error: 'Formato no soportado. Use csv, xlsx o pdf' });
  } catch (err) {
    next(err);
  }
}));

export default router;