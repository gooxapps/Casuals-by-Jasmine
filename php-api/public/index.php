<?php
declare(strict_types=1);

use Cbj\Config\Env;
use Cbj\Cors;
use Cbj\Database;
use Cbj\Response;
use Cbj\Routes\AdminRoutes;
use Cbj\Routes\CheckoutRoutes;
use Cbj\Routes\CustomerRoutes;
use Cbj\Routes\MediaRoutes;
use Cbj\Routes\PublicRoutes;

require_once __DIR__ . '/../config/Env.php';
require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/Cors.php';
require_once __DIR__ . '/../src/Response.php';
require_once __DIR__ . '/../src/Mappers.php';
require_once __DIR__ . '/../src/Auth.php';
require_once __DIR__ . '/../src/StoreHelpers.php';
require_once __DIR__ . '/../src/SquareClient.php';
require_once __DIR__ . '/../src/PdfInvoice.php';
require_once __DIR__ . '/../src/Routes/PublicRoutes.php';
require_once __DIR__ . '/../src/Routes/CustomerRoutes.php';
require_once __DIR__ . '/../src/Routes/CheckoutRoutes.php';
require_once __DIR__ . '/../src/Routes/MediaRoutes.php';
require_once __DIR__ . '/../src/Routes/AdminRoutes.php';

Env::load(__DIR__ . '/../.env');
Cors::handle();

$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
$rawPath = (string) parse_url((string) ($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH);

$stripPrefixes = [];
$appUrlPath = parse_url(Env::get('APP_URL', ''), PHP_URL_PATH);
if (is_string($appUrlPath) && $appUrlPath !== '' && $appUrlPath !== '/') {
    $stripPrefixes[] = rtrim($appUrlPath, '/');
}

$scriptDir = str_replace('\\', '/', dirname((string) ($_SERVER['SCRIPT_NAME'] ?? '')));
$scriptDir = rtrim($scriptDir, '/');
if ($scriptDir !== '' && $scriptDir !== '/' && $scriptDir !== '.') {
    $stripPrefixes[] = $scriptDir;
    $parentDir = preg_replace('#/public$#', '', $scriptDir);
    if (is_string($parentDir) && $parentDir !== '' && $parentDir !== '/') {
        $stripPrefixes[] = rtrim($parentDir, '/');
    }
}
$stripPrefixes[] = '/clientapis/cbj';

usort($stripPrefixes, static fn (string $a, string $b): int => strlen($b) <=> strlen($a));

$path = $rawPath;
foreach ($stripPrefixes as $prefix) {
    if ($prefix !== '' && ($path === $prefix || str_starts_with($path, $prefix . '/'))) {
        $path = substr($path, strlen($prefix));
        break;
    }
}

$path = preg_replace('#^/public(?=/|$)#', '', $path) ?? $path;
$path = '/' . ltrim($path, '/');
if ($path !== '/') {
    $path = rtrim($path, '/');
}

try {
    if ($method === 'GET' && ($path === '/' || $path === '')) {
        Response::json([
            'status' => 'ok',
            'service' => 'Casuals by Jasmine (CBJ) PHP API',
            'version' => '1.1.0',
            'currency' => 'CAD',
        ]);
    }

    if ($method === 'GET' && $path === '/api/health') {
        Database::queryOne('SELECT 1 AS ok');
        Response::json([
            'status' => 'ok',
            'version' => '1.1.0',
            'database' => 'mysql',
            'runtime' => 'php-' . PHP_VERSION,
        ]);
    }

    if ($method === 'GET' && $path === '/robots.txt') {
        PublicRoutes::robotsTxt();
    }
    if ($method === 'GET' && $path === '/sitemap.xml') {
        PublicRoutes::sitemapXml();
    }

    // Serve uploaded media files
    if ($method === 'GET' && preg_match('#^/(?:api/media|uploads)/([^/]+)$#', $path, $m)) {
        MediaRoutes::serve(rawurldecode($m[1]));
    }

    // Public Storefront & Catalog Routes
    if ($method === 'GET' && $path === '/api/storefront') {
        PublicRoutes::storefront();
    }
    if ($method === 'GET' && $path === '/api/products') {
        PublicRoutes::products();
    }
    if ($method === 'GET' && preg_match('#^/api/products/([^/]+)$#', $path, $m)) {
        PublicRoutes::productDetail(rawurldecode($m[1]));
    }
    if ($method === 'GET' && $path === '/api/collections') {
        PublicRoutes::collections();
    }
    if ($method === 'GET' && preg_match('#^/api/collections/([^/]+)$#', $path, $m)) {
        PublicRoutes::collectionDetail(rawurldecode($m[1]));
    }
    if ($method === 'GET' && preg_match('#^/api/pages/([^/]+)$#', $path, $m)) {
        PublicRoutes::page(rawurldecode($m[1]));
    }
    if ($method === 'GET' && $path === '/api/events') {
        PublicRoutes::events();
    }
    if ($method === 'GET' && $path === '/api/reviews') {
        PublicRoutes::reviews();
    }
    if ($method === 'POST' && $path === '/api/newsletter') {
        PublicRoutes::newsletter();
    }
    if ($method === 'POST' && $path === '/api/shipping-tax-quote') {
        PublicRoutes::shippingTaxQuote();
    }
    if ($method === 'POST' && $path === '/api/contact') {
        PublicRoutes::contact();
    }

    // Customer & Public Order Lookup Routes
    if ($method === 'POST' && $path === '/api/customer/register') {
        CustomerRoutes::register();
    }
    if ($method === 'POST' && $path === '/api/customer/login') {
        CustomerRoutes::login();
    }
    if ($method === 'POST' && $path === '/api/customer/reset-password') {
        CustomerRoutes::resetPassword();
    }
    if ($method === 'GET' && $path === '/api/customer/me') {
        CustomerRoutes::me();
    }
    if (($method === 'PUT' || $method === 'PATCH') && $path === '/api/customer/me') {
        CustomerRoutes::updateMe();
    }
    if ($method === 'GET' && $path === '/api/customer/addresses') {
        CustomerRoutes::addresses();
    }
    if ($method === 'POST' && $path === '/api/customer/addresses') {
        CustomerRoutes::addAddress();
    }
    if ($method === 'DELETE' && preg_match('#^/api/customer/addresses/([^/]+)$#', $path, $m)) {
        CustomerRoutes::deleteAddress(rawurldecode($m[1]));
    }
    if ($method === 'GET' && $path === '/api/customer/orders') {
        CustomerRoutes::orders();
    }
    if ($method === 'GET' && preg_match('#^/api/customer/orders/([^/]+)/invoice\.pdf$#', $path, $m)) {
        CustomerRoutes::orderInvoicePdf(rawurldecode($m[1]));
    }
    if ($method === 'GET' && preg_match('#^/api/customer/orders/([^/]+)$#', $path, $m)) {
        CustomerRoutes::orderByReference(rawurldecode($m[1]));
    }
    if ($method === 'GET' && $path === '/api/customer/wishlist') {
        CustomerRoutes::wishlist();
    }
    if ($method === 'POST' && $path === '/api/customer/wishlist') {
        CustomerRoutes::addWishlist();
    }
    if ($method === 'DELETE' && preg_match('#^/api/customer/wishlist/([^/]+)$#', $path, $m)) {
        CustomerRoutes::removeWishlist(rawurldecode($m[1]));
    }
    if ($method === 'POST' && $path === '/api/customer/reviews') {
        CustomerRoutes::submitReview();
    }

    // Checkout & Payment Webhook Routes
    if ($method === 'POST' && $path === '/api/checkout') {
        CheckoutRoutes::checkout();
    }
    if ($method === 'POST' && preg_match('#^/api/orders/([^/]+)/verify-square$#', $path, $m)) {
        CheckoutRoutes::verifySquareOrder(rawurldecode($m[1]));
    }
    if ($method === 'POST' && preg_match('#^/api/orders/([^/]+)/retry-square$#', $path, $m)) {
        CheckoutRoutes::retrySquareOrder(rawurldecode($m[1]));
    }
    if ($method === 'POST' && $path === '/api/orders/whatsapp') {
        CheckoutRoutes::whatsappOrder();
    }
    if ($method === 'POST' && $path === '/api/orders/bank-transfer') {
        CheckoutRoutes::bankTransferOrder();
    }
    if ($method === 'POST' && $path === '/api/orders/pay-on-delivery') {
        CheckoutRoutes::payOnDeliveryOrder();
    }
    if ($method === 'POST' && $path === '/api/payments/square/charge') {
        CheckoutRoutes::squareCharge();
    }
    if ($method === 'POST' && $path === '/api/webhooks/square') {
        CheckoutRoutes::squareWebhook();
    }
    if ($method === 'POST' && $path === '/api/payments/flutterwave/initialize') {
        CheckoutRoutes::flutterwaveInitialize();
    }
    if ($method === 'GET' && $path === '/api/payments/flutterwave/verify') {
        CheckoutRoutes::flutterwaveVerify();
    }
    if ($method === 'POST' && $path === '/api/webhooks/flutterwave') {
        CheckoutRoutes::flutterwaveWebhook();
    }

    // Admin Auth & Bootstrap Routes
    if ($method === 'GET' && $path === '/api/admin/bootstrap-status') {
        AdminRoutes::bootstrapStatus();
    }
    if ($method === 'POST' && $path === '/api/admin/bootstrap') {
        AdminRoutes::bootstrap();
    }
    if ($method === 'POST' && $path === '/api/admin/login') {
        AdminRoutes::login();
    }
    if ($method === 'POST' && $path === '/api/admin/reset-password') {
        AdminRoutes::resetPassword();
    }
    if ($method === 'GET' && $path === '/api/admin/session') {
        AdminRoutes::session();
    }
    if ($method === 'POST' && $path === '/api/admin/logout') {
        AdminRoutes::logout();
    }
    if ($method === 'GET' && $path === '/api/admin/me') {
        AdminRoutes::me();
    }

    // Admin Dashboard & Catalog Routes
    if ($method === 'GET' && $path === '/api/admin/overview') {
        AdminRoutes::overview();
    }
    if ($method === 'GET' && $path === '/api/admin/products') {
        AdminRoutes::listProducts();
    }
    if ($method === 'POST' && $path === '/api/admin/products') {
        AdminRoutes::createProduct();
    }
    if ($method === 'PUT' && preg_match('#^/api/admin/products/([^/]+)$#', $path, $m)) {
        AdminRoutes::updateProduct(rawurldecode($m[1]));
    }
    if ($method === 'DELETE' && preg_match('#^/api/admin/products/([^/]+)$#', $path, $m)) {
        AdminRoutes::deleteProduct(rawurldecode($m[1]));
    }

    if ($method === 'GET' && $path === '/api/admin/collections') {
        AdminRoutes::listCollections();
    }
    if ($method === 'POST' && $path === '/api/admin/collections') {
        AdminRoutes::createCollection();
    }
    if ($method === 'PUT' && preg_match('#^/api/admin/collections/([^/]+)$#', $path, $m)) {
        AdminRoutes::updateCollection(rawurldecode($m[1]));
    }
    if ($method === 'DELETE' && preg_match('#^/api/admin/collections/([^/]+)$#', $path, $m)) {
        AdminRoutes::deleteCollection(rawurldecode($m[1]));
    }

    // Admin Orders & Invoices
    if ($method === 'GET' && $path === '/api/admin/orders/export/csv') {
        AdminRoutes::exportOrdersCsv();
    }
    if ($method === 'GET' && $path === '/api/admin/orders') {
        AdminRoutes::listOrders();
    }
    if ($method === 'PATCH' && preg_match('#^/api/admin/orders/([^/]+)$#', $path, $m)) {
        AdminRoutes::updateOrder(rawurldecode($m[1]));
    }
    if ($method === 'POST' && preg_match('#^/api/admin/orders/([^/]+)/manual-payment-confirm$#', $path, $m)) {
        AdminRoutes::manualPaymentConfirm(rawurldecode($m[1]));
    }

    if ($method === 'GET' && $path === '/api/admin/invoices/export/csv') {
        AdminRoutes::exportInvoicesCsv();
    }
    if ($method === 'GET' && preg_match('#^/api/admin/invoices/(order|custom)/([^/]+)/pdf$#', $path, $m)) {
        AdminRoutes::invoicePdf($m[1], rawurldecode($m[2]));
    }
    if ($method === 'GET' && $path === '/api/admin/invoices') {
        AdminRoutes::listInvoices();
    }
    if ($method === 'POST' && $path === '/api/admin/invoices') {
        AdminRoutes::createInvoice();
    }
    if ($method === 'PATCH' && preg_match('#^/api/admin/invoices/custom/([^/]+)$#', $path, $m)) {
        AdminRoutes::updateCustomInvoice(rawurldecode($m[1]));
    }
    if ($method === 'DELETE' && preg_match('#^/api/admin/invoices/custom/([^/]+)$#', $path, $m)) {
        AdminRoutes::deleteCustomInvoice(rawurldecode($m[1]));
    }

    // Admin Customers & Inventory
    if ($method === 'GET' && $path === '/api/admin/customers') {
        AdminRoutes::listCustomers();
    }
    if ($method === 'GET' && preg_match('#^/api/admin/customers/([^/]+)$#', $path, $m)) {
        AdminRoutes::customerDetail(rawurldecode($m[1]));
    }
    if ($method === 'PATCH' && preg_match('#^/api/admin/customers/([^/]+)$#', $path, $m)) {
        AdminRoutes::updateCustomer(rawurldecode($m[1]));
    }
    if ($method === 'GET' && $path === '/api/admin/inventory') {
        AdminRoutes::inventory();
    }
    if ($method === 'POST' && $path === '/api/admin/inventory/adjust') {
        AdminRoutes::adjustInventory();
    }

    // Admin Reviews, Events, Pages, Homepage, Navigation, Settings, Media, Users, Logs, Inquiries, Entitlements
    if ($method === 'GET' && $path === '/api/admin/reviews') {
        AdminRoutes::listReviews();
    }
    if ($method === 'PATCH' && preg_match('#^/api/admin/reviews/([^/]+)$#', $path, $m)) {
        AdminRoutes::updateReview(rawurldecode($m[1]));
    }
    if ($method === 'DELETE' && preg_match('#^/api/admin/reviews/([^/]+)$#', $path, $m)) {
        AdminRoutes::deleteReview(rawurldecode($m[1]));
    }

    if ($method === 'GET' && $path === '/api/admin/events') {
        AdminRoutes::listEvents();
    }
    if ($method === 'POST' && $path === '/api/admin/events') {
        AdminRoutes::createEvent();
    }
    if ($method === 'PUT' && preg_match('#^/api/admin/events/([^/]+)$#', $path, $m)) {
        AdminRoutes::updateEvent(rawurldecode($m[1]));
    }
    if ($method === 'DELETE' && preg_match('#^/api/admin/events/([^/]+)$#', $path, $m)) {
        AdminRoutes::deleteEvent(rawurldecode($m[1]));
    }

    if ($method === 'GET' && $path === '/api/admin/pages') {
        AdminRoutes::listPages();
    }
    if ($method === 'POST' && $path === '/api/admin/pages') {
        AdminRoutes::createPage();
    }
    if ($method === 'PUT' && preg_match('#^/api/admin/pages/([^/]+)$#', $path, $m)) {
        AdminRoutes::updatePage(rawurldecode($m[1]));
    }
    if ($method === 'DELETE' && preg_match('#^/api/admin/pages/([^/]+)$#', $path, $m)) {
        AdminRoutes::deletePage(rawurldecode($m[1]));
    }

    if ($method === 'GET' && $path === '/api/admin/homepage') {
        AdminRoutes::getHomepage();
    }
    if ($method === 'PUT' && $path === '/api/admin/homepage') {
        AdminRoutes::updateHomepage();
    }
    if ($method === 'GET' && $path === '/api/admin/navigation') {
        AdminRoutes::getNavigation();
    }
    if ($method === 'PUT' && $path === '/api/admin/navigation') {
        AdminRoutes::updateNavigation();
    }
    if ($method === 'GET' && $path === '/api/admin/settings') {
        AdminRoutes::getSettings();
    }
    if (($method === 'GET' || $method === 'POST') && $path === '/api/admin/square/verify') {
        AdminRoutes::verifySquare();
    }
    if ($method === 'PUT' && $path === '/api/admin/settings') {
        AdminRoutes::updateSettings();
    }

    if ($method === 'GET' && $path === '/api/admin/media') {
        MediaRoutes::listMedia();
    }
    if ($method === 'POST' && $path === '/api/admin/media/upload') {
        MediaRoutes::upload();
    }
    if ($method === 'PATCH' && preg_match('#^/api/admin/media/([^/]+)$#', $path, $m)) {
        MediaRoutes::updateMedia(rawurldecode($m[1]));
    }
    if ($method === 'DELETE' && preg_match('#^/api/admin/media/([^/]+)$#', $path, $m)) {
        MediaRoutes::deleteMedia(rawurldecode($m[1]));
    }

    if ($method === 'GET' && $path === '/api/admin/users') {
        AdminRoutes::listUsers();
    }
    if ($method === 'POST' && $path === '/api/admin/users') {
        AdminRoutes::createUser();
    }
    if ($method === 'PATCH' && preg_match('#^/api/admin/users/([^/]+)$#', $path, $m)) {
        AdminRoutes::updateUser(rawurldecode($m[1]));
    }

    if ($method === 'GET' && $path === '/api/admin/audit-logs') {
        AdminRoutes::auditLogs();
    }
    if ($method === 'GET' && $path === '/api/admin/contact-messages') {
        AdminRoutes::listContactMessages();
    }
    if ($method === 'PATCH' && preg_match('#^/api/admin/contact-messages/([^/]+)$#', $path, $m)) {
        AdminRoutes::updateContactMessage(rawurldecode($m[1]));
    }
    if ($method === 'GET' && $path === '/api/admin/entitlements') {
        AdminRoutes::listEntitlements();
    }
    if ($method === 'POST' && $path === '/api/admin/entitlements/activate') {
        AdminRoutes::activateEntitlement();
    }

    Response::error('Route not found: ' . $method . ' ' . $path, 404);
} catch (\PDOException $e) {
    $isDev = strtolower(Env::get('APP_ENV', 'production')) !== 'production';
    Response::error($isDev ? ('Database error: ' . $e->getMessage()) : 'Database connection or query error.', 500);
} catch (\Throwable $e) {
    $isDev = strtolower(Env::get('APP_ENV', 'production')) !== 'production';
    Response::error($isDev ? ('Server error: ' . $e->getMessage()) : 'Internal server error.', 500);
}
