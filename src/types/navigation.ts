import { HospitalDelivery } from './delivery';

export type RootStackParamList = {
  Login: undefined;
  Dashboard: undefined;
  DeliveryDetail: {
    deliveryId: string;
    delivery?: HospitalDelivery;
  };
};
