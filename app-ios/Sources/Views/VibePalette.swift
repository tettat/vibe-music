import SwiftUI

// MARK: - VibePalette

/// Shared warm-tone color palette matching the Android version.
/// All colors automatically adapt between light and dark mode.
enum VibePalette {

    // MARK: Backgrounds

    /// Light #FFFBF5 → Dark ~#1A1614
    static let backgroundTop = Color(UIColor { trait in
        trait.userInterfaceStyle == .dark
            ? UIColor(red: 0.102, green: 0.086, blue: 0.078, alpha: 1) // #1A1614
            : UIColor(red: 1.000, green: 0.984, blue: 0.961, alpha: 1) // #FFFBF5
    })

    /// Light #FDF2E7 → Dark ~#211C18
    static let backgroundMid = Color(UIColor { trait in
        trait.userInterfaceStyle == .dark
            ? UIColor(red: 0.129, green: 0.110, blue: 0.094, alpha: 1) // #211C18
            : UIColor(red: 0.992, green: 0.949, blue: 0.906, alpha: 1) // #FDF2E7
    })

    /// Light #F7E8D7 → Dark ~#28211B
    static let backgroundBottom = Color(UIColor { trait in
        trait.userInterfaceStyle == .dark
            ? UIColor(red: 0.157, green: 0.129, blue: 0.106, alpha: 1) // #28211B
            : UIColor(red: 0.969, green: 0.910, blue: 0.843, alpha: 1) // #F7E8D7
    })

    // MARK: Cards

    /// Light #FFF9F0 → Dark ~#2A2320
    static let card = Color(UIColor { trait in
        trait.userInterfaceStyle == .dark
            ? UIColor(red: 0.165, green: 0.137, blue: 0.125, alpha: 1) // #2A2320
            : UIColor(red: 1.000, green: 0.976, blue: 0.941, alpha: 1) // #FFF9F0
    })

    /// Light #FFF3E3 → Dark ~#302823
    static let cardAlt = Color(UIColor { trait in
        trait.userInterfaceStyle == .dark
            ? UIColor(red: 0.188, green: 0.157, blue: 0.137, alpha: 1) // #302823
            : UIColor(red: 1.000, green: 0.953, blue: 0.890, alpha: 1) // #FFF3E3
    })

    /// Light #F3D9C6 → Dark ~#4A3D35
    static let cardSelected = Color(UIColor { trait in
        trait.userInterfaceStyle == .dark
            ? UIColor(red: 0.290, green: 0.239, blue: 0.208, alpha: 1) // #4A3D35
            : UIColor(red: 0.953, green: 0.851, blue: 0.776, alpha: 1) // #F3D9C6
    })

    // MARK: Border

    /// Light #E7CDB8 → Dark ~#3E3530
    static let borderSoft = Color(UIColor { trait in
        trait.userInterfaceStyle == .dark
            ? UIColor(red: 0.243, green: 0.208, blue: 0.188, alpha: 1) // #3E3530
            : UIColor(red: 0.906, green: 0.804, blue: 0.722, alpha: 1) // #E7CDB8
    })

    // MARK: Text

    /// Light #5C4735 → Dark ~#E8D5C5
    static let textPrimary = Color(UIColor { trait in
        trait.userInterfaceStyle == .dark
            ? UIColor(red: 0.910, green: 0.835, blue: 0.773, alpha: 1) // #E8D5C5
            : UIColor(red: 0.361, green: 0.278, blue: 0.208, alpha: 1) // #5C4735
    })

    /// Light #8C725A → Dark ~#A89080
    static let textSecondary = Color(UIColor { trait in
        trait.userInterfaceStyle == .dark
            ? UIColor(red: 0.659, green: 0.565, blue: 0.502, alpha: 1) // #A89080
            : UIColor(red: 0.549, green: 0.447, blue: 0.353, alpha: 1) // #8C725A
    })

    // MARK: Accent

    /// Light #CD866F → Dark ~#D49278
    static let accent = Color(UIColor { trait in
        trait.userInterfaceStyle == .dark
            ? UIColor(red: 0.831, green: 0.573, blue: 0.471, alpha: 1) // #D49278
            : UIColor(red: 0.804, green: 0.525, blue: 0.435, alpha: 1) // #CD866F
    })

    /// Light #B8654F → Dark ~#C47058
    static let accentStrong = Color(UIColor { trait in
        trait.userInterfaceStyle == .dark
            ? UIColor(red: 0.769, green: 0.439, blue: 0.345, alpha: 1) // #C47058
            : UIColor(red: 0.722, green: 0.396, blue: 0.310, alpha: 1) // #B8654F
    })

    // MARK: Chips

    /// Light #F0D8C2 → Dark ~#3D322A
    static let chip = Color(UIColor { trait in
        trait.userInterfaceStyle == .dark
            ? UIColor(red: 0.239, green: 0.196, blue: 0.165, alpha: 1) // #3D322A
            : UIColor(red: 0.941, green: 0.847, blue: 0.761, alpha: 1) // #F0D8C2
    })

    /// Light #E6B59E → Dark ~#5A4538
    static let chipSelected = Color(UIColor { trait in
        trait.userInterfaceStyle == .dark
            ? UIColor(red: 0.353, green: 0.271, blue: 0.220, alpha: 1) // #5A4538
            : UIColor(red: 0.902, green: 0.710, blue: 0.620, alpha: 1) // #E6B59E
    })

    /// Light #E5B1A9 → Dark ~#6B3F38
    static let chipDanger = Color(UIColor { trait in
        trait.userInterfaceStyle == .dark
            ? UIColor(red: 0.420, green: 0.247, blue: 0.220, alpha: 1) // #6B3F38
            : UIColor(red: 0.898, green: 0.694, blue: 0.663, alpha: 1) // #E5B1A9
    })

    // MARK: Semantic

    /// Light #4FA67B → Dark ~#5AB888
    static let success = Color(UIColor { trait in
        trait.userInterfaceStyle == .dark
            ? UIColor(red: 0.353, green: 0.722, blue: 0.533, alpha: 1) // #5AB888
            : UIColor(red: 0.310, green: 0.651, blue: 0.482, alpha: 1) // #4FA67B
    })

    /// Light #B28B46 → Dark ~#C49B52
    static let warning = Color(UIColor { trait in
        trait.userInterfaceStyle == .dark
            ? UIColor(red: 0.769, green: 0.608, blue: 0.322, alpha: 1) // #C49B52
            : UIColor(red: 0.698, green: 0.545, blue: 0.275, alpha: 1) // #B28B46
    })

    /// Light #C86B60 → Dark ~#D47B70
    static let error = Color(UIColor { trait in
        trait.userInterfaceStyle == .dark
            ? UIColor(red: 0.831, green: 0.482, blue: 0.439, alpha: 1) // #D47B70
            : UIColor(red: 0.784, green: 0.420, blue: 0.376, alpha: 1) // #C86B60
    })

    /// Light #7A8EC9 → Dark ~#8A9ED6
    static let info = Color(UIColor { trait in
        trait.userInterfaceStyle == .dark
            ? UIColor(red: 0.541, green: 0.620, blue: 0.839, alpha: 1) // #8A9ED6
            : UIColor(red: 0.478, green: 0.557, blue: 0.788, alpha: 1) // #7A8EC9
    })

    // MARK: Gradient

    /// The vertical gradient used for the main background.
    static let backgroundGradient = LinearGradient(
        colors: [backgroundTop, backgroundMid, backgroundBottom],
        startPoint: .top,
        endPoint: .bottom
    )
}
