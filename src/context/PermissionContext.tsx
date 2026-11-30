'use client';

import React, { createContext, useContext, useMemo } from 'react';
import { Employee } from '@/types/finance';

export interface PermissionContextType {
  currentEmployee: Employee | null;
  hasPermission: (permissionId: string) => boolean;
}

const PermissionContext = createContext<PermissionContextType | null>(null);

interface PermissionProviderProps {
  children: React.ReactNode;
  currentEmployee?: Employee | null;
  hasPermission?: (permissionId: string) => boolean;
}

export const PermissionProvider: React.FC<PermissionProviderProps> = ({
  children,
  currentEmployee = null,
  hasPermission: propHasPermission,
}) => {
  const hasPermission = useMemo(() => {
    if (propHasPermission) return propHasPermission;
    return (permissionId: string): boolean => {
      if (!currentEmployee) return false;
      if (currentEmployee.role === 'مدير النظام') return true;
      const perms = currentEmployee.permissions || [];
      if (perms.includes(permissionId)) return true;

      // Safe hierarchy fallback logic:
      // Viewing permissions can be inherited by management/operational counterparts
      if (permissionId === 'BORROWERS_VIEW' && (perms.includes('BORROWERS_MANAGE') || perms.includes('INSTALLMENTS_PAY') || perms.includes('OVERDUE_MANAGE'))) return true;
      if (permissionId === 'INVENTORY_VIEW' && perms.includes('INVENTORY_MANAGE')) return true;
      if (permissionId === 'CONTRACTS_VIEW' && (perms.includes('CONTRACTS_CREATE') || perms.includes('INSTALLMENTS_PAY') || perms.includes('CONTRACTS_PRINT'))) return true;
      if (permissionId === 'INVESTORS_VIEW' && perms.includes('INVESTORS_MANAGE')) return true;
      if (permissionId === 'FUNDS_MANAGE' && perms.includes('COMPANY_FUND_MANAGE')) return true;

      return false;
    };
  }, [currentEmployee, propHasPermission]);

  const value = useMemo(
    () => ({
      currentEmployee: currentEmployee || null,
      hasPermission,
    }),
    [currentEmployee, hasPermission]
  );

  return (
    <PermissionContext.Provider value={value}>
      {children}
    </PermissionContext.Provider>
  );
};

export const usePermissions = (): PermissionContextType => {
  const context = useContext(PermissionContext);
  if (!context) {
    return {
      currentEmployee: null,
      hasPermission: () => false,
    };
  }
  return context;
};

export const PermissionGate: React.FC<{
  permission: string | string[];
  fallback?: React.ReactNode;
  children: React.ReactNode;
}> = ({ permission, fallback = null, children }) => {
  const { hasPermission } = usePermissions();
  const allowed = Array.isArray(permission)
    ? permission.some((p) => hasPermission(p))
    : hasPermission(permission);
  if (!allowed) return <>{fallback}</>;
  return <>{children}</>;
};

