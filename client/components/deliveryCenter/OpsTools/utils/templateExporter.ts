import pdfMake from 'pdfmake/build/pdfmake';
import pdfFonts from 'pdfmake/build/vfs_fonts';
import type { TDocumentDefinitions, Content } from 'pdfmake/interfaces';
import { Document, Packer, Paragraph, Table, TableRow, TableCell, TextRun, HeadingLevel } from 'docx';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
(pdfMake as any).vfs = pdfFonts.vfs;

const MODULE_LABELS: Record<string, string> = {
  'service-topology': '服务拓扑',
  'server-resources': '服务端资源',
  'server-os': '服务器OS',
  'desktop-os': '桌面OS',
  'deployment-method': '部署方式',
};

function buildModuleContent(module: any, resourceTypes: Map<string, any>): Content {
  const sections: Content[] = [];

  if (module.description) {
    sections.push({ text: module.description, style: 'description' });
  }

  if (module.resourceItems && module.resourceItems.length > 0) {
    // Build columns dynamically from the first item's resource type fields
    const firstItem = module.resourceItems[0];
    const rt = resourceTypes.get(firstItem.resourceTypeId);
    if (!rt || !rt.fields || rt.fields.length === 0) {
      sections.push({ text: '（无资源类型信息）', style: 'empty' });
      return { stack: sections };
    }

    // Use actual field names as column headers
    const columns = rt.fields.map((f: any) => f.name);
    const tableBody: any[] = [columns.map((name: string) => ({ text: name, style: 'tableHeader' }))];

    module.resourceItems.forEach((item: any) => {
      const row = rt.fields.map((field: any) => {
        const value = item.fields?.[field.name];
        return value !== undefined && value !== null && value !== '' ? String(value) : '-';
      });
      tableBody.push(row);
    });

    sections.push({
      table: {
        headerRows: 1,
        body: tableBody,
      },
      layout: 'lightHorizontalLines',
    });
  }

  return { stack: sections };
}

const MODULE_KEYS = [
  { key: 'service-topology', label: '服务拓扑' },
  { key: 'server-resources', label: '服务端资源' },
  { key: 'server-os', label: '服务器OS' },
  { key: 'desktop-os', label: '桌面OS' },
  { key: 'deployment-method', label: '部署方式' },
];

export function exportTemplateToPdf(template: any, resourceTypes: any[]) {
  const rtMap = new Map(resourceTypes.map((rt: any) => [rt.id, rt]));

  const docDefinition: TDocumentDefinitions = {
    content: [
      { text: template.name, style: 'title' },
      { text: `环境: ${template.environment}  |  用户规模: ${template.user_range}  |  中间件: ${template.middleware}`, style: 'subtitle' },
      { text: '\n' },
      ...(MODULE_KEYS.map(m => {
        const module = template.modules?.find((mod: any) => mod.moduleKey === m.key);
        return [
          { text: MODULE_LABELS[m.key] || m.key, style: 'sectionHeader', pageBreak: m.key !== MODULE_KEYS[0].key ? 'before' : undefined },
          module ? buildModuleContent(module, rtMap) : { text: '（无内容）', style: 'empty' },
        ];
      }).flat() as Content[]),
    ],
    styles: {
      title: { fontSize: 18, bold: true },
      subtitle: { fontSize: 10, color: '#666' },
      sectionHeader: { fontSize: 14, bold: true, margin: [0, 10, 0, 5] },
      tableHeader: { bold: true, fillColor: '#f0f0f0' },
      description: { fontSize: 10, color: '#444', margin: [0, 0, 0, 10] },
      empty: { fontSize: 10, color: '#999', italics: true },
    },
    defaultStyle: { fontSize: 10 },
  };

  pdfMake.createPdf(docDefinition).download(`${template.name || 'deployment-template'}.pdf`);
}

export async function exportTemplateToWord(template: any, resourceTypes: any[]) {
  const rtMap = new Map(resourceTypes.map((rt: any) => [rt.id, rt]));

  const children: (Paragraph | Table)[] = [];

  // Title
  children.push(new Paragraph({
    text: template.name,
    heading: HeadingLevel.HEADING_1,
  }));

  // Meta
  children.push(new Paragraph({
    children: [
      new TextRun({ text: `环境: ${template.environment}  |  用户规模: ${template.user_range}  |  中间件: ${template.middleware}` }),
    ],
  }));

  children.push(new Paragraph({ text: '' }));

  // Modules
  template.modules?.forEach((module: any) => {
    children.push(new Paragraph({
      text: MODULE_LABELS[module.moduleKey] || module.moduleKey,
      heading: HeadingLevel.HEADING_2,
    }));

    if (module.description) {
      children.push(new Paragraph({ text: module.description }));
    }

    if (module.resourceItems?.length > 0) {
      // Build columns dynamically from the first item's resource type fields
      const firstItem = module.resourceItems[0];
      const rt = rtMap.get(firstItem.resourceTypeId);
      if (!rt || !rt.fields || rt.fields.length === 0) {
        children.push(new Paragraph({ text: '（无资源类型信息）' }));
      } else {
        const columns = rt.fields.map((f: any) => f.name);
        const rows = [
          new TableRow({
            children: columns.map((name: string) =>
              new TableCell({ children: [new Paragraph({ text: name })] })
            ),
          }),
          ...module.resourceItems.map((item: any) => {
            return new TableRow({
              children: rt.fields.map((field: any) => {
                const value = item.fields?.[field.name];
                const text = value !== undefined && value !== null && value !== '' ? String(value) : '-';
                return new TableCell({ children: [new Paragraph({ text })] });
              })
            });
          }),
        ];
        children.push(new Table({ rows }));
      }
    }

    children.push(new Paragraph({ text: '' }));
  });

  const doc = new Document({
    sections: [{ children }],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${template.name || 'deployment-template'}.docx`;
  a.click();
  URL.revokeObjectURL(url);
}
