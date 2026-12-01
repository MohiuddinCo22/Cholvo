import 'package:flutter/material.dart';

void main() {
  runApp(const CholvoCustomerBootstrap());
}

/// Temporary migration bootstrap only. Do not treat this as the final customer UI.
class CholvoCustomerBootstrap extends StatelessWidget {
  const CholvoCustomerBootstrap({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'CHOLVO Customer',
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
              Icon(Icons.delivery_dining, size: 56),
              SizedBox(height: 16),
              Text('CHOLVO Customer', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700)),
              SizedBox(height: 8),
              Text('Flutter migration foundation — existing app remains unchanged.'),
            ],
          ),
        ),
      ),
    );
  }
}
