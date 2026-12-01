import 'package:flutter/material.dart';

void main() {
  runApp(const CholvoMerchantBootstrap());
}

/// Temporary migration bootstrap only. Existing merchant workflows are not ported yet.
class CholvoMerchantBootstrap extends StatelessWidget {
  const CholvoMerchantBootstrap({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'CHOLVO Merchant',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF123B66)),
        useMaterial3: true,
      ),
      home: const _BootstrapScreen(),
    );
  }
}

class _BootstrapScreen extends StatelessWidget {
  const _BootstrapScreen();

  @override
  Widget build(BuildContext context) {
    return const Scaffold(
      body: Center(
        child: Padding(
          padding: EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.storefront, size: 56),
              SizedBox(height: 16),
              Text('CHOLVO Merchant', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700)),
              SizedBox(height: 8),
              Text('Flutter migration foundation — existing app remains unchanged.'),
            ],
          ),
        ),
      ),
    );
  }
}
