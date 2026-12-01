import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';

/// Mirrors the existing Customer App identity contract:
/// Bangladesh phone number -> <phone>@cholvo.app Firebase Auth email.
String normalizeBdPhone(String input) => input.replaceAll(RegExp(r'\s+'), '');

bool isValidBdPhone(String input) =>
    RegExp(r'^01[0-9]{9}$').hasMatch(normalizeBdPhone(input));

String customerEmailForPhone(String input) {
  final phone = normalizeBdPhone(input);
  if (!isValidBdPhone(phone)) {
    throw const FormatException('Enter a valid 11-digit Bangladesh mobile number.');
  }
  return '$phone@cholvo.app';
}

class CustomerAccountNotFoundException implements Exception {
  const CustomerAccountNotFoundException();

  @override
  String toString() => 'This Firebase account is not registered as a CHOLVO customer.';
}

class CustomerAuthRepository {
  CustomerAuthRepository({
    FirebaseAuth? auth,
    FirebaseFirestore? firestore,
  })  : _auth = auth ?? FirebaseAuth.instance,
        _firestore = firestore ?? FirebaseFirestore.instance;

  final FirebaseAuth _auth;
  final FirebaseFirestore _firestore;

  Stream<User?> authStateChanges() => _auth.authStateChanges();

  User? get currentUser => _auth.currentUser;

  Future<UserCredential> signIn({
    required String phone,
    required String password,
  }) async {
    final credential = await _auth.signInWithEmailAndPassword(
      email: customerEmailForPhone(phone),
      password: password,
    );
    final user = credential.user;
    if (user == null) {
      await _auth.signOut();
      throw const CustomerAccountNotFoundException();
    }

    final profile = await _firestore.collection('customers').doc(user.uid).get();
    if (!profile.exists) {
      await _auth.signOut();
      throw const CustomerAccountNotFoundException();
    }
    return credential;
  }

  Future<UserCredential> register({
    required String name,
    required String phone,
    required String password,
    String? address,
  }) async {
    final cleanName = name.trim();
    if (cleanName.isEmpty || cleanName.length > 120) {
      throw const FormatException('Enter your name (up to 120 characters).');
    }
    if (password.length < 6) {
      throw const FormatException('Password must contain at least 6 characters.');
    }

    final credential = await _auth.createUserWithEmailAndPassword(
      email: customerEmailForPhone(phone),
      password: password,
    );
    final user = credential.user;
    if (user == null) {
      throw StateError('Firebase did not return a newly created user.');
    }

    final cleanAddress = (address ?? '').trim();
    final addresses = cleanAddress.isEmpty
        ? <Map<String, dynamic>>[]
        : <Map<String, dynamic>>[
            {'id': 'main', 'label': 'Home', 'text': cleanAddress.substring(0, cleanAddress.length > 230 ? 230 : cleanAddress.length)}
          ];

    await _firestore.collection('customers').doc(user.uid).set({
      'name': cleanName,
      'phone': normalizeBdPhone(phone),
      'address': addresses.isEmpty ? '' : addresses.first['text'],
      'addresses': addresses,
      'createdAt': FieldValue.serverTimestamp(),
    });
    return credential;
  }

  Future<void> signOut() => _auth.signOut();

  Future<String> freshIdToken() async {
    final user = _auth.currentUser;
    if (user == null) throw StateError('UNAUTHENTICATED');
    final token = await user.getIdToken();
    if (token == null || token.isEmpty) throw StateError('Unable to obtain Firebase ID token.');
    return token;
  }
}
