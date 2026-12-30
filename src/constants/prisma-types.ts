export const History = {
    Id: true,
    ChangedById: true,
    Action: true,
    PreviousLongUrl: true,
    NewLongUrl: true,
    PreviousExpiration: true,
    NewExpiration: true,
    ChangedAt: true,
};

export const Url = {
    Id: true,
    LongUrl: true,
    ShortUrl: true,
    IsActive: true,
    Title: true,
    Clicks: true,
    ExpiresAt: true,
    Created: true,
    Updated: true,
    History: {
        select: History,
    },
    _count: {
        select: {
            ClickLog: true,
            History: true,
        },
    },
};

export const User = {
    Id: true,
    Username: true,
    Role: true,
    Email: true,
    EmailVerified: true,
    AvatarUrl: true,
    IsActive: true,
    IsDeleted: true,
    Created: true,
    Updated: true,
};

export const AdminUsers = {
    Id: true,
    Username: true,
    AvatarUrl: true,
    Role: true,
    Email: true,
    Created: true,
    EmailVerified: true,
    IsActive: true,
    IsDeleted: true,
    _count: {
        select: {
            Url: true,
        },
    },
};

export const Plan = {
    Id: true,
    Name: true,
    Price: true,
    PlanCode: true,
    MaxUrlsPerMonth: true,
    MaxQrCodesPerMonth: true,
    MaxUrls: true,
    MaxClicks: true,
    CustomSlug: true,
    Analytics: true,
    IsActive: true,
    AnnualPrice: true,
};

export const Subscription = {
    Id: true,
    UserId: true,
    PlanId: true,
    PlanName: true,
    PlanCustomSlug: true,
    PlanMaxUrls: true,
    PlanMaxMurlsPerMonth: true,
    MaxQrCodesPerMonth: true,
    PlanMaxClicks: true,
    PlanPrice: true,
    BillingCycle: true,
    IsActive: true,
    Status: true,
    GatewaySubscriptionCode: true,
    GatewayCustomerCode: true,
    StartDate: true,
    CancelledAt: true,
    EndDate: true,
    Created: true,
    Updated: true,
};

export const Payment = {
    Id: true,
    UserId: true,
    SubscriptionId: true,
    Amount: true,
    Currency: true,
    Status: true,
    Reference: true,
    Description: true,
    // PaystackRef: true,
    PaystackChannel: true,
    PaidAt: true,
    Created: true,
    Updated: true,
};
