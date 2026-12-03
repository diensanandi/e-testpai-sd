// Generator Ekspor Excel (.xlsx) Murni JavaScript - 100% Offline Tanpa Library Eksternal
// Menghasilkan file OOXML .xlsx valid yang dapat langsung dibuka oleh Microsoft Excel, LibreOffice, & Google Sheets.

(function (global) {
  function xmlEscape(str) {
    return String(str === null || str === undefined ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function colLetter(colIndex) {
    let n = colIndex + 1;
    let s = "";
    while (n > 0) {
      const rem = (n - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  // CRC-32 Lookup Table for ZIP
  const crcTable = (function () {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[i] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function encodeUtf8(str) {
    return new TextEncoder().encode(str);
  }

  function makeZip(files) {
    // files: Array of { name: string, data: Uint8Array }
    const localChunks = [];
    const centralChunks = [];
    let offset = 0;

    files.forEach((f) => {
      const nameBytes = encodeUtf8(f.name);
      const data = f.data;
      const crc = crc32(data);
      const size = data.length;

      // Local File Header (30 bytes + name)
      const lf = new ArrayBuffer(30 + nameBytes.length);
      const lv = new DataView(lf);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true); // version needed
      lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
      lv.setUint16(8, 0, true); // method 0 = store
      lv.setUint16(10, 0, true); // mod time
      lv.setUint16(12, 0x5421, true); // mod date
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true); // extra len
      new Uint8Array(lf, 30).set(nameBytes);

      localChunks.push(new Uint8Array(lf), data);

      // Central Directory Header (46 bytes + name)
      const cd = new ArrayBuffer(46 + nameBytes.length);
      const cv = new DataView(cd);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0x5421, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      new Uint8Array(cd, 46).set(nameBytes);

      centralChunks.push(new Uint8Array(cd));
      offset += 30 + nameBytes.length + size;
    });

    const centralStart = offset;
    let centralSize = 0;
    centralChunks.forEach((c) => { centralSize += c.length; });

    // End of Central Directory (22 bytes)
    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, centralStart, true);
    ev.setUint16(20, 0, true);

    const totalLen = offset + centralSize + 22;
    const out = new Uint8Array(totalLen);
    let pos = 0;
    localChunks.forEach((c) => { out.set(c, pos); pos += c.length; });
    centralChunks.forEach((c) => { out.set(c, pos); pos += c.length; });
    out.set(new Uint8Array(eocd), pos);
    return out;
  }

  function buildWorksheetXml(rows, colWidths) {
    // styles:
    // 0 = normal
    // 1 = title bold large
    // 2 = subtitle muted
    // 3 = table header (blue fill, white bold, border)
    // 4 = data cell left (border)
    // 5 = data cell center (border)
    // 6 = summary bold (light blue fill, border)
    const colsXml = colWidths
      .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
      .join("");

    const rowsXml = rows
      .map((row, rIdx) => {
        const rNum = rIdx + 1;
        const cellsXml = row.cells
          .map((cell, cIdx) => {
            const ref = colLetter(cIdx) + rNum;
            const style = cell.style !== undefined ? cell.style : 0;
            if (typeof cell.value === "number" && !Number.isNaN(cell.value)) {
              return `<c r="${ref}" s="${style}"><v>${cell.value}</v></c>`;
            }
            return `<c r="${ref}" t="inlineStr" s="${style}"><is><t>${xmlEscape(cell.value)}</t></is></c>`;
          })
          .join("");
        const ht = row.height ? ` ht="${row.height}" customHeight="1"` : "";
        return `<row r="${rNum}"${ht}>${cellsXml}</row>`;
      })
      .join("");

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews><sheetView workbookViewId="0"/></sheetViews>
  <sheetFormatPr defaultRowHeight="20"/>
  <cols>${colsXml}</cols>
  <sheetData>${rowsXml}</sheetData>
</worksheet>`;
  }

  function exportResultsToXlsx({ rowsData, schoolInfo, filterLabel, averageScore }) {
    const nowStr = new Date().toLocaleString("id-ID");
    const rows = [
      {
        height: 26,
        cells: [{ value: "REKAPITULASI HASIL PENILAIAN E-TEST PAI SD", style: 1 }]
      },
      {
        height: 18,
        cells: [{ value: `${schoolInfo.schoolName || "Sekolah Dasar"} • ${schoolInfo.semester || ""} (${schoolInfo.academicYear || ""})`, style: 2 }]
      },
      {
        height: 18,
        cells: [{ value: `Filter: ${filterLabel} • Diunduh: ${nowStr}`, style: 2 }]
      },
      { height: 10, cells: [{ value: "", style: 0 }] },
      {
        height: 24,
        cells: [
          { value: "Nomor", style: 3 },
          { value: "Nama siswa", style: 3 },
          { value: "Kelas", style: 3 },
          { value: "Jumlah soal", style: 3 },
          { value: "Jawaban benar", style: 3 },
          { value: "Jawaban salah", style: 3 },
          { value: "Nilai akhir", style: 3 },
          { value: "Keterangan", style: 3 }
        ]
      }
    ];

    rowsData.forEach((r, idx) => {
      rows.push({
        height: 21,
        cells: [
          { value: idx + 1, style: 5 },
          { value: r.studentName, style: 4 },
          { value: r.className, style: 5 },
          { value: Number(r.totalQuestions), style: 5 },
          { value: Number(r.correctCount), style: 5 },
          { value: Number(r.wrongCount), style: 5 },
          { value: Number(r.score), style: 5 },
          { value: r.keterangan, style: 4 }
        ]
      });
    });

    rows.push({
      height: 22,
      cells: [
        { value: "", style: 6 },
        { value: "Rata-rata Nilai", style: 6 },
        { value: "", style: 6 },
        { value: "", style: 6 },
        { value: "", style: 6 },
        { value: "", style: 6 },
        { value: Number(averageScore), style: 6 },
        { value: `Total ${rowsData.length} siswa`, style: 6 }
      ]
    });

    const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

    const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

    const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Rekap Nilai PAI SD" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

    const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

    const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="4">
    <font><sz val="11"/><name val="Calibri"/><color rgb="FF1E293B"/></font>
    <font><b/><sz val="14"/><name val="Calibri"/><color rgb="FF1D4ED8"/></font>
    <font><sz val="10"/><name val="Calibri"/><color rgb="FF475569"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1D4ED8"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEFF6FF"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border/>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="7">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    <xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
  </cellXfs>
</styleSheet>`;

    const sheetXml = buildWorksheetXml(rows, [8, 28, 13, 14, 15, 15, 13, 30]);

    const zipBytes = makeZip([
      { name: "[Content_Types].xml", data: encodeUtf8(contentTypes) },
      { name: "_rels/.rels", data: encodeUtf8(rootRels) },
      { name: "xl/workbook.xml", data: encodeUtf8(workbookXml) },
      { name: "xl/_rels/workbook.xml.rels", data: encodeUtf8(workbookRels) },
      { name: "xl/styles.xml", data: encodeUtf8(stylesXml) },
      { name: "xl/worksheets/sheet1.xml", data: encodeUtf8(sheetXml) }
    ]);

    const blob = new Blob([zipBytes], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `Rekap-Nilai-ETEST-PAI-SD-${stamp}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  global.ETestXlsx = { exportResultsToXlsx };
})(window);
