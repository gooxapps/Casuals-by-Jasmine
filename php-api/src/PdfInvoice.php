<?php
declare(strict_types=1);

namespace Cbj;

/**
 * Zero-dependency pure PHP PDF 1.4 invoice renderer for Casuals by Jasmine (CBJ).
 */
final class PdfInvoice
{
    private static function esc(string $text): string
    {
        // Convert common UTF-8 punctuation to safe ASCII/Latin-1 equivalents for standard Type1 Helvetica
        $map = [
            "\xE2\x80\x94" => '-', // em dash
            "\xE2\x80\x93" => '-', // en dash
            "\xC2\xB7" => '-',     // middle dot
            "\xE2\x80\xA2" => '*', // bullet
            "\xE2\x80\x98" => "'",
            "\xE2\x80\x99" => "'",
            "\xE2\x80\x9C" => '"',
            "\xE2\x80\x9D" => '"',
            "\xC3\x97" => 'x',
        ];
        $clean = strtr($text, $map);
        $clean = preg_replace('/[^\x20-\x7E]/', '?', $clean) ?? '';
        return str_replace(['\\', '(', ')'], ['\\\\', '\\(', '\\)'], $clean);
    }

    private static function textCmd(float $x, float $y, string $text, string $font = 'F1', int $size = 10, string $rgb = '0.07 0.07 0.07'): string
    {
        return sprintf(
            "BT /%s %d Tf %s rg 1 0 0 1 %.2f %.2f Tm (%s) Tj ET\n",
            $font,
            $size,
            $rgb,
            $x,
            $y,
            self::esc($text)
        );
    }

    /**
     * @param array<string, mixed> $invoice
     * @param array<string, mixed> $settings
     */
    public static function render(array $invoice, array $settings): string
    {
        // US Letter: 612 x 792 pt
        $pageW = 612.0;
        $pageH = 792.0;
        $pinkRgb = '0.831 0.078 0.353';   // #D4145A
        $inkRgb = '0.067 0.067 0.067';    // #111111
        $mutedRgb = '0.333 0.333 0.333';  // #555555
        $whiteRgb = '1 1 1';

        $pagesContent = [];
        $stream = '';

        $startHeader = static function (array $inv, array $cfg) use (&$stream, $pageW, $pageH, $pinkRgb, $inkRgb, $mutedRgb): void {
            // Top pink bar
            $stream .= sprintf("%s rg 0 %.2f %.2f 10 re f\n", $pinkRgb, $pageH - 10, $pageW);
            // Store header left
            $stream .= self::textCmd(48, $pageH - 42, (string) ($cfg['store_name'] ?? 'Casuals by Jasmine'), 'F2', 17, $inkRgb);
            $stream .= self::textCmd(48, $pageH - 58, (string) ($cfg['tagline'] ?? 'Elegance. Confidence. Comfort.'), 'F1', 9, $pinkRgb);
            $contact = implode(' - ', array_filter([
                (string) ($cfg['business_address'] ?? 'Canada'),
                (string) ($cfg['contact_email'] ?? ''),
                (string) ($cfg['contact_phone'] ?? ''),
            ]));
            $stream .= self::textCmd(48, $pageH - 73, substr($contact, 0, 68), 'F1', 8, $mutedRgb);

            // Right header
            $stream .= self::textCmd(420, $pageH - 42, 'INVOICE', 'F2', 20, $pinkRgb);
            $stream .= self::textCmd(420, $pageH - 58, 'No: ' . (string) ($inv['invoice_number'] ?? ''), 'F2', 9, $inkRgb);
            $stream .= self::textCmd(420, $pageH - 71, 'Ref: ' . (string) ($inv['reference'] ?? ''), 'F1', 8, $mutedRgb);
            $issuedRaw = (string) ($inv['issued_at'] ?? gmdate('Y-m-d'));
            $issuedDate = substr($issuedRaw, 0, 10);
            $stream .= self::textCmd(420, $pageH - 83, 'Issued: ' . $issuedDate, 'F1', 8, $mutedRgb);

            // Divider line
            $stream .= sprintf("0.88 0.89 0.91 RG 1 w 48 %.2f m %.2f %.2f l S\n", $pageH - 98, $pageW - 48, $pageH - 98);
        };

        $startHeader($invoice, $settings);

        // Info boxes
        $boxTop = $pageH - 112;
        $boxH = 82.0;
        $boxBottom = $boxTop - $boxH;
        $stream .= sprintf("0.98 0.98 0.98 rg 0.88 0.89 0.91 RG 48 %.2f 270 %.2f re B\n", $boxBottom, $boxH);
        $stream .= sprintf("1.00 0.945 0.965 rg 0.96 0.76 0.83 RG 330 %.2f 234 %.2f re B\n", $boxBottom, $boxH);

        $showPii = ($invoice['includePii'] ?? true) !== false;
        $stream .= self::textCmd(60, $boxTop - 16, 'BILLED TO', 'F2', 8, $pinkRgb);
        $stream .= self::textCmd(60, $boxTop - 32, substr((string) ($invoice['customer_name'] ?? 'Valued Customer'), 0, 40), 'F2', 10, $inkRgb);

        $addrLines = [];
        if ($showPii && !empty($invoice['customer_email'])) {
            $addrLines[] = substr((string) $invoice['customer_email'], 0, 42);
        }
        if ($showPii && !empty($invoice['customer_phone'])) {
            $addrLines[] = substr((string) $invoice['customer_phone'], 0, 32);
        }
        $loc = implode(', ', array_filter([
            $showPii ? (string) ($invoice['address_line'] ?? '') : '',
            (string) ($invoice['city'] ?? ''),
            (string) ($invoice['province_state'] ?? ''),
            (string) ($invoice['country'] ?? ''),
            $showPii ? (string) ($invoice['postal_code'] ?? '') : '',
        ]));
        if ($loc !== '') {
            $addrLines[] = substr($loc, 0, 46);
        }
        if (count($addrLines) === 0) {
            $addrLines[] = 'Canada / USA Delivery';
        }
        $ay = $boxTop - 46;
        foreach (array_slice($addrLines, 0, 3) as $line) {
            $stream .= self::textCmd(60, $ay, $line, 'F1', 8, $mutedRgb);
            $ay -= 12;
        }

        // Right summary box
        $stream .= self::textCmd(342, $boxTop - 16, 'PAYMENT & ORDER SUMMARY', 'F2', 8, $pinkRgb);
        $stream .= self::textCmd(342, $boxTop - 32, 'Payment Status: ' . (string) ($invoice['payment_status'] ?? 'Pending'), 'F1', 9, $inkRgb);
        $stream .= self::textCmd(342, $boxTop - 45, 'Order Status: ' . (string) ($invoice['order_status'] ?? 'Open'), 'F1', 9, $inkRgb);
        $stream .= self::textCmd(342, $boxTop - 58, 'Channel: ' . strtoupper((string) ($invoice['channel'] ?? 'store')), 'F1', 9, $inkRgb);
        $stream .= self::textCmd(342, $boxTop - 71, 'Currency: ' . (string) ($invoice['currency'] ?? 'CAD'), 'F1', 9, $inkRgb);

        // Table Header
        $drawTableHeader = static function (float $topY) use (&$stream, $inkRgb, $whiteRgb): void {
            $stream .= sprintf("%s rg 48 %.2f 516 22 re f\n", $inkRgb, $topY - 22);
            $stream .= self::textCmd(56, $topY - 14, 'ITEM', 'F2', 8, $whiteRgb);
            $stream .= self::textCmd(286, $topY - 14, 'SIZE / COLOUR', 'F2', 8, $whiteRgb);
            $stream .= self::textCmd(395, $topY - 14, 'QTY', 'F2', 8, $whiteRgb);
            $stream .= self::textCmd(435, $topY - 14, 'UNIT PRICE', 'F2', 8, $whiteRgb);
            $stream .= self::textCmd(506, $topY - 14, 'TOTAL', 'F2', 8, $whiteRgb);
        };

        $curY = $boxBottom - 20;
        $drawTableHeader($curY);
        $curY -= 36;

        $items = is_array($invoice['items'] ?? null) ? $invoice['items'] : [];
        foreach ($items as $idx => $item) {
            if ($curY < 180) {
                $pagesContent[] = $stream;
                $stream = '';
                $startHeader($invoice, $settings);
                $curY = $pageH - 125;
                $drawTableHeader($curY);
                $curY -= 36;
            }
            if ($idx % 2 === 1) {
                $stream .= sprintf("0.98 0.98 0.98 rg 48 %.2f 516 20 re f\n", $curY - 5);
            }
            $desc = substr((string) ($item['description'] ?? 'CBJ Garment'), 0, 38);
            $var = substr((string) ($item['variant'] ?? 'Standard'), 0, 18);
            $qty = (string) ($item['quantity'] ?? 1);
            $unit = StoreHelpers::formatCad((int) ($item['unit_price_cents'] ?? 0));
            $lineTotal = StoreHelpers::formatCad((int) ($item['line_total_cents'] ?? 0));

            $stream .= self::textCmd(56, $curY, $desc, 'F2', 9, $inkRgb);
            $stream .= self::textCmd(286, $curY, $var, 'F1', 8, $mutedRgb);
            $stream .= self::textCmd(402, $curY, $qty, 'F1', 9, $mutedRgb);
            $stream .= self::textCmd(435, $curY, $unit, 'F1', 8, $mutedRgb);
            $stream .= self::textCmd(502, $curY, $lineTotal, 'F2', 9, $inkRgb);
            $stream .= sprintf("0.90 0.91 0.92 RG 0.5 w 48 %.2f m 564 %.2f l S\n", $curY - 6, $curY - 6);
            $curY -= 22;
        }

        if ($curY < 165) {
            $pagesContent[] = $stream;
            $stream = '';
            $startHeader($invoice, $settings);
            $curY = $pageH - 135;
        }

        // Totals Block
        $sumY = $curY - 12;
        if (!empty($invoice['notes'])) {
            $stream .= self::textCmd(48, $sumY, 'NOTES', 'F2', 8, $pinkRgb);
            $stream .= self::textCmd(48, $sumY - 14, substr((string) $invoice['notes'], 0, 48), 'F1', 8, $mutedRgb);
        }

        $stream .= self::textCmd(360, $sumY, 'Subtotal:', 'F1', 9, $mutedRgb);
        $stream .= self::textCmd(490, $sumY, StoreHelpers::formatCad((int) ($invoice['subtotal_cents'] ?? 0)), 'F1', 9, $inkRgb);

        $shipLabel = !empty($invoice['shipping_method_name'])
            ? 'Shipping (' . substr((string) $invoice['shipping_method_name'], 0, 18) . '):'
            : 'Shipping:';
        $stream .= self::textCmd(360, $sumY - 16, $shipLabel, 'F1', 9, $mutedRgb);
        $stream .= self::textCmd(490, $sumY - 16, StoreHelpers::formatCad((int) ($invoice['shipping_cents'] ?? 0)), 'F1', 9, $inkRgb);

        $stream .= self::textCmd(360, $sumY - 32, 'Tax:', 'F1', 9, $mutedRgb);
        $stream .= self::textCmd(490, $sumY - 32, StoreHelpers::formatCad((int) ($invoice['tax_cents'] ?? 0)), 'F1', 9, $inkRgb);

        $stream .= sprintf("%s rg 352 %.2f 212 26 re f\n", $pinkRgb, $sumY - 68);
        $stream .= self::textCmd(362, $sumY - 58, 'Total Due / Paid', 'F2', 10, $whiteRgb);
        $stream .= self::textCmd(486, $sumY - 58, StoreHelpers::formatCad((int) ($invoice['total_cents'] ?? 0)), 'F2', 10, $whiteRgb);

        // Footer
        $stream .= sprintf("0.88 0.89 0.91 RG 1 w 48 64 m 564 64 l S\n");
        $stream .= self::textCmd(180, 46, 'Thank you for shopping with Casuals by Jasmine!', 'F2', 10, $pinkRgb);
        $stream .= self::textCmd(145, 32, ($settings['store_name'] ?? 'Casuals by Jasmine (CBJ)') . ' - Official CAD Tax Invoice', 'F1', 8, $mutedRgb);

        $pagesContent[] = $stream;

        // Build PDF objects
        $objects = [];
        $pageObjectIds = [];
        $font1Id = 3;
        $font2Id = 4;
        $nextId = 5;

        foreach ($pagesContent as $content) {
            $pageId = $nextId++;
            $contentId = $nextId++;
            $pageObjectIds[] = $pageId;

            $objects[$pageId] = sprintf(
                "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %.0f %.0f] /Resources << /Font << /F1 %d 0 R /F2 %d 0 R >> >> /Contents %d 0 R >>",
                $pageW,
                $pageH,
                $font1Id,
                $font2Id,
                $contentId
            );
            $objects[$contentId] = sprintf("<< /Length %d >>\nstream\n%s\nendstream", strlen($content), $content);
        }

        $kids = implode(' ', array_map(static fn (int $id): string => $id . ' 0 R', $pageObjectIds));
        $objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
        $objects[2] = sprintf('<< /Type /Pages /Kids [%s] /Count %d >>', $kids, count($pageObjectIds));
        $objects[$font1Id] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
        $objects[$font2Id] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>';

        ksort($objects);

        $pdf = "%PDF-1.4\n";
        $offsets = [0 => 0];
        foreach ($objects as $id => $body) {
            $offsets[$id] = strlen($pdf);
            $pdf .= "{$id} 0 obj\n{$body}\nendobj\n";
        }
        $xrefPos = strlen($pdf);
        $maxId = max(array_keys($objects));
        $pdf .= "xref\n0 " . ($maxId + 1) . "\n";
        $pdf .= "0000000000 65535 f \n";
        for ($i = 1; $i <= $maxId; $i++) {
            $pdf .= sprintf("%010d 00000 n \n", $offsets[$i]);
        }
        $pdf .= "trailer\n<< /Size " . ($maxId + 1) . " /Root 1 0 R >>\nstartxref\n{$xrefPos}\n%%EOF\n";

        return $pdf;
    }
}
