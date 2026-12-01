import 'dart:convert';

import 'package:http/http.dart' as http;

/// The default is the CHOLVO staging API. Production must be selected
/// explicitly at build time with --dart-define=CHOLVO_API_BASE=...
const cholvoApiBase = String.fromEnvironment(
  'CHOLVO_API_BASE',
  defaultValue: 'https://dev-rider-management.cholvo.pages.dev',
);

class CholvoApiException implements Exception {
  const CholvoApiException({
    required this.statusCode,
    required this.code,
    required this.message,
  });

  final int statusCode;
  final String code;
  final String message;

  @override
  String toString() => 'CholvoApiException($statusCode, $code): $message';
}

/// Authenticated API client. Authorization decisions remain on the backend.
class CholvoApiClient {
  CholvoApiClient({
    required Future<String?> Function() tokenProvider,
    http.Client? httpClient,
    String? baseUrl,
  })  : _tokenProvider = tokenProvider,
        _http = httpClient ?? http.Client(),
        _baseUrl = (baseUrl ?? cholvoApiBase).replaceFirst(RegExp(r'/+$'), '');

  final Future<String?> Function() _tokenProvider;
  final http.Client _http;
  final String _baseUrl;

  Future<Map<String, dynamic>> get(String path) async {
    final token = await _requireToken();
    final response = await _http.get(
      _uri(path),
      headers: {'Authorization': 'Bearer $token', 'Accept': 'application/json'},
    );
    return _decode(response, requireOkFlag: false);
  }

  Future<Map<String, dynamic>> post(
    String path, {
    required Map<String, dynamic> body,
    required String idempotencyKey,
  }) async {
    if (idempotencyKey.trim().isEmpty) {
      throw ArgumentError.value(idempotencyKey, 'idempotencyKey', 'Required for POST requests.');
    }
    final token = await _requireToken();
    final response = await _http.post(
      _uri(path),
      headers: {
        'Authorization': 'Bearer $token',
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: jsonEncode(body),
    );
    return _decode(response, requireOkFlag: true);
  }

  Uri _uri(String path) {
    final normalizedPath = path.startsWith('/') ? path : '/$path';
    return Uri.parse('$_baseUrl/api$normalizedPath');
  }

  Future<String> _requireToken() async {
    final token = await _tokenProvider();
    if (token == null || token.isEmpty) throw StateError('UNAUTHENTICATED');
    return token;
  }

  Map<String, dynamic> _decode(
    http.Response response, {
    required bool requireOkFlag,
  }) {
    Map<String, dynamic> payload;
    try {
      final decoded = jsonDecode(response.body);
      payload = decoded is Map<String, dynamic> ? decoded : <String, dynamic>{};
    } on FormatException {
      payload = <String, dynamic>{};
    }

    final success = response.statusCode >= 200 &&
        response.statusCode < 300 &&
        (!requireOkFlag || payload['ok'] == true);
    if (!success) {
      final error = payload['error'];
      final errorMap = error is Map<String, dynamic> ? error : <String, dynamic>{};
      throw CholvoApiException(
        statusCode: response.statusCode,
        code: (errorMap['code'] ?? 'API_REQUEST_FAILED').toString(),
        message: (errorMap['message'] ?? errorMap['code'] ?? 'CHOLVO API request failed').toString(),
      );
    }
    return payload;
  }

  void close() => _http.close();
}
