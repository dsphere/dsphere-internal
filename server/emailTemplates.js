
export const getEmailTemplate = (title, content, actionUrl = null, actionText = 'View Details') => {
    return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <style>
        body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f3f4f6; margin: 0; padding: 0; -webkit-font-smoothing: antialiased; }
        .container { max-width: 600px; margin: 40px auto; background: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1); border: 1px solid #e5e7eb; }
        .header { background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%); padding: 40px 30px; text-align: center; }
        .logo-text { color: #ffffff; margin: 0; font-size: 28px; font-weight: 800; text-transform: uppercase; letter-spacing: 2px; text-shadow: 0 2px 4px rgba(0,0,0,0.1); }
        .content { padding: 40px; color: #374151; font-size: 16px; line-height: 1.6; }
        .title { color: #111827; margin-top: 0; margin-bottom: 24px; font-size: 22px; font-weight: 700; }
        .info-box { background-color: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 20px; margin: 24px 0; }
        .label { font-size: 12px; text-transform: uppercase; color: #6b7280; font-weight: 600; letter-spacing: 0.5px; margin-bottom: 4px; display: block; }
        .value { color: #111827; font-weight: 500; font-size: 15px; margin-bottom: 16px; display: block; }
        .value:last-child { margin-bottom: 0; }
        .button-container { text-align: center; margin-top: 40px; margin-bottom: 10px; }
        .button { background-color: #2563eb; color: #ffffff !important; padding: 14px 32px; text-decoration: none; border-radius: 8px; font-weight: 600; display: inline-block; transition: all 0.2s; box-shadow: 0 4px 6px -1px rgba(37, 99, 235, 0.3); }
        .button:hover { background-color: #1d4ed8; transform: translateY(-1px); box-shadow: 0 6px 8px -1px rgba(37, 99, 235, 0.4); }
        .footer { background: #f9fafb; padding: 30px; text-align: center; color: #9ca3af; font-size: 13px; border-top: 1px solid #e5e7eb; }
        .footer p { margin: 8px 0; }
        .highlight { color: #2563eb; font-weight: 600; }
        strong { color: #111827; font-weight: 600; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1 class="logo-text">DSphere Internal</h1>
        </div>
        <div class="content">
          <h2 class="title">${title}</h2>
          ${content}
          
          ${actionUrl ? `
          <div class="button-container">
            <a href="${actionUrl}" class="button">${actionText}</a>
          </div>
          ` : ''}
        </div>
        <div class="footer">
          <p>&copy; ${new Date().getFullYear()} DSphere Solutions.</p>
          <p>Authorized personnel only. Please do not reply to this automated message.</p>
        </div>
      </div>
    </body>
    </html>
  `;
};
