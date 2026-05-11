
import { decodeEmailContent } from './emailDecoder.js';
import iconv from 'iconv-lite';
import { jest } from '@jest/globals';

describe('Email Decoder', () => {
    beforeEach(() => {
        jest.restoreAllMocks();
    });

    it('should return empty string for null/undefined content', () => {
        expect(decodeEmailContent(null)).toBe('');
        expect(decodeEmailContent(undefined)).toBe('');
    });

    it('should return original content if no encoding/charset specified', () => {
        const content = 'Hello World';
        expect(decodeEmailContent(content)).toBe(content);
    });

    describe('Base64 Decoding', () => {
        it('should decode base64 utf-8 content', () => {
            const content = 'Hello World';
            const base64 = Buffer.from(content).toString('base64');
            const mimePart = 'Content-Transfer-Encoding: base64\r\ncharset="utf-8"';
            
            expect(decodeEmailContent(base64, mimePart)).toBe(content);
        });

        it('should decode base64 gbk content', () => {
            const content = '你好世界';
            const base64 = iconv.encode(content, 'gbk').toString('base64');
            const mimePart = 'Content-Transfer-Encoding: base64\r\ncharset="gbk"';
            
            expect(decodeEmailContent(base64, mimePart)).toBe(content);
        });

        it('should fallback to utf-8 if charset not supported', () => {
            const content = 'Hello World';
            const base64 = Buffer.from(content).toString('base64');
            const mimePart = 'Content-Transfer-Encoding: base64\r\ncharset="unknown-charset"';
            
            expect(decodeEmailContent(base64, mimePart)).toBe(content);
        });

        it('should handle base64 decode errors', () => {
            const content = 'Invalid Base64';
            // Spy on Buffer.from to throw error ONLY when called with 'base64' encoding
            // But Buffer.from is used in many places.
            // Better to spy on iconv.decode or just force an error by passing something that crashes Buffer.from if possible
            // Or spy on Buffer.from and delegate to original unless specific args
            
            const originalFrom = Buffer.from;
            jest.spyOn(Buffer, 'from').mockImplementation((...args) => {
                if (args[1] === 'base64') throw new Error('Mock Error');
                return originalFrom(...args);
            });
            
            const mimePart = 'Content-Transfer-Encoding: base64';
            expect(decodeEmailContent(content, mimePart)).toBe(content);
        });
    });

    describe('Quoted-Printable Decoding', () => {
        it('should decode quoted-printable content', () => {
            const content = '=E4=BD=A0=E5=A5=BD'; // "你好" in UTF-8
            const mimePart = 'Content-Transfer-Encoding: quoted-printable\r\ncharset="utf-8"';
            
            expect(decodeEmailContent(content, mimePart)).toBe('你好');
        });

        it('should handle soft line breaks', () => {
            const content = 'Hello=\r\n World';
            const mimePart = 'Content-Transfer-Encoding: quoted-printable';
            
            expect(decodeEmailContent(content, mimePart)).toBe('Hello World');
        });

        it('should decode quoted-printable gbk content', () => {
            // "你好" in GBK is C4 E3 BA C3
            const content = '=C4=E3=BA=C3';
            const mimePart = 'Content-Transfer-Encoding: quoted-printable\r\ncharset="gbk"';
            
            expect(decodeEmailContent(content, mimePart)).toBe('你好');
        });

        it('should handle quoted-printable decode errors', () => {
            const content = '=XX';
            // Spy on Buffer.from to throw error when creating buffer from bytes
            // The code calls Buffer.from(bytes)
            const originalFrom = Buffer.from;
            jest.spyOn(Buffer, 'from').mockImplementation((...args) => {
                if (Array.isArray(args[0])) throw new Error('Mock QP Error');
                return originalFrom(...args);
            });

            const mimePart = 'Content-Transfer-Encoding: quoted-printable';
            // Should return decoded QP string (which is "=XX" decoded to bytes then stringified) or just QP decoded
            // In the code: catch -> decoded = qpDecoded
            // qpDecoded for '=XX' is '=XX' (regex doesn't match invalid hex)
            
            expect(decodeEmailContent(content, mimePart)).toBe('=XX');
        });

        it('should fallback to utf-8 if quoted-printable charset not supported', () => {
            const content = '=E4=BD=A0=E5=A5=BD'; // "你好"
            const mimePart = 'Content-Transfer-Encoding: quoted-printable\r\ncharset="unknown-charset"';
            
            expect(decodeEmailContent(content, mimePart)).toBe('你好');
        });
    });

    describe('Direct Charset Conversion', () => {
        it('should decode content with non-utf8 charset without transfer encoding', () => {
            const content = iconv.encode('你好', 'gbk').toString('binary');
            const mimePart = 'charset="gbk"';
            
            expect(decodeEmailContent(content, mimePart)).toBe('你好');
        });

        it('should handle direct charset conversion errors', () => {
            const content = 'test';
            const mimePart = 'charset="gbk"';
            
            // Spy on iconv.decode to throw
            jest.spyOn(iconv, 'decode').mockImplementation(() => {
                throw new Error('Mock Iconv Error');
            });

            expect(decodeEmailContent(content, mimePart)).toBe(content);
        });
    });

    describe('Mojibake Fixing', () => {
        it('should fix mojibake when charset is hinted but content is garbled', () => {
            const original = '测试邮件';
            const gbkBuffer = iconv.encode(original, 'gbk');
            const garbled = gbkBuffer.toString('binary'); 
            const mimePart = 'charset="gb2312"';
            
            expect(decodeEmailContent(garbled, mimePart)).toBe(original);
        });

        it('should attempt fix when replacement characters are present', () => {
            // We need a string that:
            // 1. Has no chinese
            // 2. Has replacement char or high bytes
            // 3. Can be "fixed" by one of the candidate charsets
            
            // Construct a "fixed" string first: "你好" in GBK
            const fixed = '你好';
            const gbkBytes = iconv.encode(fixed, 'gbk'); // Buffer <c4 e3 ba c3>
            
            // Treat these bytes as Latin-1 to get the "garbled" string
            const garbled = gbkBytes.toString('binary'); // "ÄãºÃ"
            
            // To trigger "hasMojibake", we need '�' or high bytes.
            // "ÄãºÃ" has high bytes (\xC4\xE3\xBA\xC3).
            
            // decodeEmailContent will try to fix "ÄãºÃ".
            // It calls Buffer.from("ÄãºÃ", 'binary') -> <c4 e3 ba c3>
            // Then iconv.decode(..., 'gbk') -> "你好"
            // "你好" has Chinese and no '�'. Success.
            
            // We pass charset='utf-8' so it doesn't trigger "hasNoChineseButShouldHave"
            // It relies on high bytes detection.
            
            expect(decodeEmailContent(garbled, 'charset="utf-8"')).toBe(fixed);
        });

        it('should fail gracefully if fix fails', () => {
             const garbled = '����';
             const mimePart = 'charset="gbk"';
             
             // Spy on iconv.decode to throw when fixing
             const originalDecode = iconv.decode;
             jest.spyOn(iconv, 'decode').mockImplementation((buf, enc) => {
                 if (enc === 'gbk' || enc === 'gb2312' || enc === 'gb18030' || enc === 'big5') {
                     throw new Error('Fix Error');
                 }
                 return originalDecode(buf, enc);
             });
             
             // Should return original garbled string
             expect(decodeEmailContent(garbled, mimePart)).toBe(garbled);
        });

        it('should continue if charset does not exist during fix', () => {
             const garbled = '����'; 
             const mimePart = 'charset="utf-8"';
             
             const spy = jest.spyOn(iconv, 'encodingExists');
             spy.mockImplementation((enc) => {
                 if (enc === 'gbk') return false;
                 return true;
             });
             
             decodeEmailContent(garbled, mimePart);
             
             expect(spy).toHaveBeenCalledWith('gbk');
        });
    });
    
    describe('General Error Handling', () => {
        it('should catch top-level errors', () => {
             // Mock string match to throw error
             const content = 'test';
             jest.spyOn(String.prototype, 'match').mockImplementation(() => {
                 throw new Error('Top level error');
             });
             
             expect(decodeEmailContent(content)).toBe(content);
        });
    });
});
