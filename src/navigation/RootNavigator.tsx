import React from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types/navigation';
import { useDeliveryAuth } from '../context/DeliveryAuthContext';
import { DeliveryLoginScreen } from '../screens/auth/DeliveryLoginScreen';
import { DeliveryDashboardScreen } from '../screens/dashboard/DeliveryDashboardScreen';
import { DeliveryDetailScreen } from '../screens/delivery/DeliveryDetailScreen';
import { colors } from '../theme/colors';

const Stack = createNativeStackNavigator<RootStackParamList>();

export const RootNavigator: React.FC = () => {
  const { isAuthenticated, isLoading } = useDeliveryAuth();

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <NavigationContainer>
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_right',
        }}
      >
        {!isAuthenticated ? (
          <Stack.Screen name="Login" component={DeliveryLoginScreen} />
        ) : (
          <>
            <Stack.Screen name="Dashboard" component={DeliveryDashboardScreen} />
            <Stack.Screen name="DeliveryDetail" component={DeliveryDetailScreen} />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
};

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
