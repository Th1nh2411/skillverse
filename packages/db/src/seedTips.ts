/**
 * Mẹo nhanh mẫu (D82) cho ba kỹ năng có nhiều người luyện nhất, để trang kỹ năng không trống khi mở demo.
 * Nội dung tự viết, giọng thân thiện, có nhắc an toàn ở chỗ cần. Không kèm media.
 * Giới hạn (trùng CHECK trong DB): tiêu đề ≤ 80, nội dung ≤ 1000, tối đa 8 bước, mỗi bước ≤ 140 ký tự.
 */
export type TipSeed = {
  skill: string;
  author: string;
  /** Mốc (skill_levels.level) mà mẹo giúp; bỏ trống = mẹo chung của kỹ năng. */
  level?: number;
  title: string;
  body: string;
  steps: string[];
  /** Đăng cách đây bao nhiêu giờ. */
  hoursAgo: number;
  /** Số người (lấy theo thứ tự danh sách người dùng seed, bỏ tác giả) thả cảm xúc / lưu. */
  likes: number;
  saves: number;
};

export const TIPS: TipSeed[] = [
  // ----------------------------------------------------------------- Thắt nút dây
  {
    skill: "that-nut-day", author: "quocbao", level: 1, hoursAgo: 30, likes: 7, saves: 6,
    title: "Bowline: nhớ bằng chuyện con thỏ và cái cây",
    body: "Mình dạy em trai nút Bowline bằng một câu chuyện, mười phút là em tự thắt được. Vòng nhỏ là cái hang, đầu dây là con thỏ, phần dây dài là cái cây. Kể đúng thứ tự thì tay tự đi đúng đường.",
    steps: [
      "Tạo một vòng nhỏ trên phần dây dài, để phần dây dài nằm phía dưới: đó là cái hang.",
      "Thỏ (đầu dây) chui từ dưới hang lên.",
      "Thỏ chạy vòng ra sau cái cây (phần dây dài).",
      "Thỏ chui ngược xuống hang theo đúng lối vừa lên.",
      "Một tay giữ thỏ, một tay giữ cái cây, kéo căng cho nút siết lại.",
    ],
  },
  {
    skill: "that-nut-day", author: "thuha", level: 1, hoursAgo: 52, likes: 5, saves: 4,
    title: "Ba dấu hiệu Bowline của bạn đã thắt đúng",
    body: "Thắt xong đừng vội kéo thử bằng cả người. Nhìn nhanh ba chỗ này trước, sai chỗ nào là thấy ngay. Nút đúng thì kéo căng không tuột, lúc cần vẫn tháo ra nhẹ nhàng.\n\nLưu ý: đây là mẹo để luyện tay. Đừng dùng nút tự thắt để treo người hay leo trèo khi chưa có người có chuyên môn kiểm tra.",
    steps: [
      "Đầu dây thừa nằm BÊN TRONG vòng lớn, không chĩa ra ngoài.",
      "Đầu dây thừa dài ít nhất bằng một bàn tay.",
      "Lật mặt sau: hai sợi song song ôm quanh phần dây dài, không bắt chéo nhau.",
      "Muốn tháo: bẻ gập phần cổ nút đang ôm dây dài về phía trước, nút lỏng ra ngay.",
    ],
  },
  {
    skill: "that-nut-day", author: "ducanh", level: 2, hoursAgo: 20, likes: 6, saves: 5,
    title: "Clove hitch trong 3 giây: xếp hai vòng rồi tròng vào cọc",
    body: "Nếu đầu cọc để trống (cọc lều, cán chổi, tay nắm), bạn không cần quấn dây quanh cọc. Làm sẵn hai vòng trên tay rồi tròng vào là xong, nhanh hơn hẳn khi làm mốc Ba nút.\n\nNút này dễ trượt khi dây bị xoay qua lại, nên chỉ dùng buộc tạm. Đừng dùng cho thứ gì nặng treo phía trên đầu.",
    steps: [
      "Cầm dây bằng hai tay, tạo hai vòng giống hệt nhau, cùng một chiều xoắn.",
      "Chồng hai vòng lên nhau sao cho hai đầu dây bị kẹp ở GIỮA hai vòng.",
      "Tròng cả hai vòng vào đầu cọc, kéo hai đầu dây về hai phía.",
      "Thấy hình chữ X trên cọc là đúng. Kéo mà dây tuột thẳng ra thì chồng hai vòng theo chiều ngược lại.",
    ],
  },
  {
    skill: "that-nut-day", author: "maianh", level: 3, hoursAgo: 75, likes: 4, saves: 3,
    title: "Bowline một tay: tập với dây to và hơi cứng trước",
    body: "Lúc mới tập một tay mình toàn bị tuột vòng vì dùng dây giày mềm oặt. Đổi sang dây dù to cỡ ngón tay út, hơi cứng, vòng tự đứng yên nên tay chỉ cần lo đúng động tác. Thuộc rồi hẵng quay lại dây mềm.\n\nTập ở tư thế ngồi, dây quấn quanh eo. Không quấn dây quanh cổ hay chỗ nào có thể bị siết.",
    steps: [
      "Quấn dây quanh eo, tay thuận cầm đầu dây ngắn, thừa ra khoảng hai gang tay.",
      "Đặt đầu dây đè lên phần dây dài, xoay cổ tay một vòng để dây dài quấn thành vòng quanh cổ tay.",
      "Dùng ngón tay đưa đầu dây vòng ra sau phần dây dài rồi kẹp lại.",
      "Rút bàn tay khỏi vòng, kéo theo đầu dây. Siết lại là xong.",
    ],
  },
  {
    skill: "that-nut-day", author: "bientap", level: 4, hoursAgo: 120, likes: 8, saves: 8,
    title: "Mốc Tám nút: chia thành bốn nhóm cho dễ nhớ",
    body: "Thuộc tám nút rời rạc thì dễ quên giữa chừng. Mình gom lại theo công dụng, mỗi nhóm thắt liền một mạch và đọc tên thành tiếng. Mỗi ngày năm phút, sau một tuần tay tự nhớ thứ tự.",
    steps: [
      "Nhóm chặn đầu dây: nút đơn, nút số 8.",
      "Nhóm tạo vòng: Bowline, vòng số 8, nút thòng lọng.",
      "Nhóm buộc vào cọc: Clove hitch, hai nửa nút.",
      "Nhóm nối hai dây: nút dẹt.",
      "Bấm giờ cả lượt. Nút nào chậm nhất thì hôm sau tập nút đó đầu tiên.",
    ],
  },

  // ----------------------------------------------------------------- Đan len
  {
    skill: "dan-len", author: "lanphuong", level: 1, hoursAgo: 26, likes: 6, saves: 6,
    title: "Mũi đều tay: để thân kim quyết định độ chặt",
    body: "Mũi chỗ lỏng chỗ chặt thường là do mỗi lần kéo sợi một lực khác nhau. Mẹo của mình: quấn sợi xong thì đẩy mũi mới lên phần thân kim (chỗ to nhất) rồi mới đan mũi kế tiếp. Thân kim đo giúp bạn, mũi nào cũng to bằng nhau.",
    steps: [
      "Quấn sợi qua ngón trỏ một vòng để sợi trượt đều, đừng nắm chặt trong lòng bàn tay.",
      "Đan mũi ở phần đầu nhọn, xong thì đẩy mũi mới lên thân kim.",
      "Không kéo sợi thêm sau khi mũi đã nằm trên thân kim.",
      "Cứ hai hàng lại trải ra bàn nhìn một lần. Thấy lệch thì sửa ngay, đừng để đến cuối.",
    ],
  },
  {
    skill: "dan-len", author: "maianh", level: 1, hoursAgo: 60, likes: 7, saves: 7,
    title: "Rớt một mũi? Cứu bằng kim móc, khỏi tháo cả hàng",
    body: "Thấy một cái thang ngang chạy dọc xuống là bạn vừa rớt mũi. Đừng hoảng và đừng tháo hết. Chỉ cần một cây kim móc nhỏ, hoặc một chiếc kẹp tóc mảnh bẻ cong đầu.\n\nVới vải đan toàn mũi lên (mặt gợn sóng hai bên), cứ leo một bậc thì đổi mặt móc một lần.",
    steps: [
      "Dừng đan, gài kim băng giữ mũi đang rớt để nó khỏi tuột thêm.",
      "Luồn kim móc vào mũi rớt từ mặt phải của vải.",
      "Móc sợi ngang thấp nhất của cái thang, kéo qua mũi. Vậy là leo được một bậc.",
      "Lặp lại từng bậc cho tới hàng đang đan.",
      "Đặt mũi trở lại kim trái, kiểm tra mũi không bị xoắn rồi đan tiếp.",
    ],
  },
  {
    skill: "dan-len", author: "lanphuong", level: 2, hoursAgo: 96, likes: 5, saves: 5,
    title: "Mép khăn thẳng tắp: trượt mũi đầu hàng",
    body: "Khăn đầu tay hay bị mép lượn sóng, chỗ thò chỗ thụt. Cách sửa đơn giản nhất mình biết: mũi đầu tiên của MỖI hàng không đan, chỉ chuyển sang kim phải. Mép sẽ thành một chuỗi mắt xích gọn gàng.\n\nNhớ làm từ hàng đầu tiên. Giữa chừng mới đổi thì mép sẽ có hai kiểu.",
    steps: [
      "Đầu hàng: xỏ kim phải vào mũi đầu tiên rồi chỉ chuyển nó sang kim phải, không quấn sợi.",
      "Đưa sợi về đúng vị trí cho mũi tiếp theo.",
      "Đan hết hàng như bình thường, kể cả mũi cuối.",
      "Hàng nào cũng làm y như vậy.",
    ],
  },
  {
    skill: "dan-len", author: "thuha", level: 3, hoursAgo: 40, likes: 4, saves: 4,
    title: "Vặn thừng lần đầu: gài kim băng để khỏi đếm nhầm hàng",
    body: "Vặn thừng xấu thường không phải do bắt chéo sai mà do bắt chéo không đều: lúc sáu hàng, lúc tám hàng. Mình gài một kim băng nhỏ vào đúng hàng vừa bắt chéo, đếm hàng từ kim băng lên là không bao giờ nhầm.\n\nChưa có kim phụ thì một cây bút chì ngắn hoặc que tre đã chuốt nhẵn dùng tạm rất ổn.",
    steps: [
      "Đan tới dải thừng, chuyển nửa số mũi của dải sang kim phụ, để kim phụ ra phía trước.",
      "Đan nửa số mũi còn lại trên kim trái.",
      "Đan tiếp các mũi đang nằm trên kim phụ.",
      "Gài kim băng vào hàng này. Đủ số hàng theo mẫu thì bắt chéo lần nữa và dời kim băng lên.",
    ],
  },
  {
    skill: "dan-len", author: "ngoclan", hoursAgo: 140, likes: 5, saves: 3,
    title: "Len hay rối? Cuộn thành bánh rút lõi trước khi đan",
    body: "Cuộn len mua về mà rút sợi từ ngoài thì nó lăn khắp nhà và xoắn sợi. Bỏ mười phút cuộn lại thành bánh rút sợi từ lõi, cuộn len sẽ nằm yên một chỗ suốt buổi đan. Không cần máy, chỉ cần một lõi giấy.",
    steps: [
      "Cắt một khe nhỏ ở đầu lõi giấy, gài đầu sợi vào khe, chừa ra chừng một gang tay.",
      "Quấn sợi chéo quanh lõi, vừa quấn vừa xoay lõi đều tay. Quấn lỏng vừa phải, đừng kéo căng.",
      "Hết sợi thì giắt đầu cuối vào mấy vòng ngoài cùng.",
      "Rút lõi giấy ra, gỡ đầu sợi ở khe. Khi đan, dùng đầu sợi từ trong lõi.",
    ],
  },

  // ----------------------------------------------------------------- Tung hứng
  {
    skill: "tung-hung", author: "ducanh", level: 2, hoursAgo: 18, likes: 8, saves: 7,
    title: "Ba bóng: tập ném mà chưa cần bắt",
    body: "Người mới hay cuống vì lo bắt. Hãy bỏ hẳn việc bắt trong mười phút đầu: ném ba quả theo nhịp phải, trái, phải rồi để cả ba rơi xuống. Khi ba quả rơi gần chân và gần nhau, tức là đường ném đã đẹp, lúc đó việc bắt gần như tự đến.\n\nTập trên giường hoặc thảm để khỏi phải chạy đi nhặt.",
    steps: [
      "Hai quả ở tay thuận, một quả ở tay kia.",
      "Ném quả thứ nhất chéo sang, cao ngang trán.",
      "Khi nó lên tới đỉnh, ném quả thứ hai từ tay kia, luồn bên trong quả thứ nhất.",
      "Quả thứ hai tới đỉnh thì ném quả thứ ba. Để cả ba rơi.",
      "Rơi gọn trước mặt 5 lần liền thì bắt đầu bắt quả đầu, rồi quả hai, rồi cả ba.",
    ],
  },
  {
    skill: "tung-hung", author: "tuankiet", level: 2, hoursAgo: 44, likes: 6, saves: 6,
    title: "Bóng cứ bay ra xa? Đứng tập trước một bức tường",
    body: "Lỗi kinh điển khi tung ba bóng: càng tung càng phải bước tới đuổi theo bóng. Đứng đối diện tường, cách chừng một cánh tay. Bóng ném ra trước sẽ chạm tường, tay bạn tự học cách ném thẳng lên.\n\nChọn chỗ thoáng, xa cửa kính, đèn bàn và màn hình.",
    steps: [
      "Đứng cách tường một cánh tay, hai khuỷu tay sát hông.",
      "Tưởng tượng một khung cửa sổ trước mặt: mỗi quả bóng nhắm vào góc trên phía đối diện.",
      "Ném từ gần giữa bụng, bắt ở phía ngoài. Bàn tay vẽ vòng tròn nhỏ hướng vào trong.",
      "Bóng chạm tường thì dừng, hít thở, làm lại chậm hơn.",
    ],
  },
  {
    skill: "tung-hung", author: "minhhoang", level: 3, hoursAgo: 70, likes: 5, saves: 5,
    title: "Qua mốc Một phút: đếm nhịp thở, đừng đếm bóng",
    body: "Mình kẹt ở 40 giây cả tuần vì cứ gần tới đích là gồng vai, ném cao dần rồi rơi. Thứ giúp mình qua mốc là ngừng đếm bóng. Mình thở chậm theo nhịp, nhìn vào khoảng không nơi bóng lên tới đỉnh chứ không nhìn tay. Bóng lệch thì hạ thấp độ cao một chút thay vì với theo.",
    steps: [
      "Bật một bài nhạc nhịp vừa, tung theo nhạc.",
      "Mắt nhìn điểm cao nhất của đường bóng, không nhìn tay.",
      "Cứ 10 giây tự nhắc: thả lỏng vai, hạ khuỷu tay.",
      "Tập các hiệp 20 giây, nghỉ 20 giây. Được 5 hiệp liền không rơi thì nâng lên 30, rồi 45 giây.",
      "Lúc quay video: đặt đồng hồ ngang tầm mắt để khỏi phải liếc xuống.",
    ],
  },
  {
    skill: "tung-hung", author: "lanphuong", level: 1, hoursAgo: 110, likes: 7, saves: 8,
    title: "Tự làm bóng tung hứng từ gạo và bóng bay",
    body: "Bóng tennis nảy lung tung, rơi một lần là đi nhặt cả buổi. Bóng gạo rơi xuống là nằm im, nắm vừa tay, làm ba quả chưa tới mười lăm phút. Mỗi quả nặng khoảng 100 đến 120 gam là vừa với tay người lớn.\n\nNhà có em bé thì cất bóng bay và mảnh cắt thừa ngay sau khi làm.",
    steps: [
      "Đong khoảng nửa chén gạo vào túi ni lông nhỏ, buộc lại thành viên tròn.",
      "Cắt bỏ phần cổ của hai quả bóng bay.",
      "Bọc quả bóng bay thứ nhất quanh túi gạo.",
      "Bọc quả thứ hai theo chiều ngược lại để che kín chỗ hở.",
      "Cân ba quả cho bằng nhau. Lệch nhau quá 10 gam thì thêm bớt gạo.",
    ],
  },
  {
    skill: "tung-hung", author: "ducanh", level: 4, hoursAgo: 150, likes: 4, saves: 4,
    title: "Bốn bóng thật ra là hai bóng mỗi tay",
    body: "Nhiều bạn cố ném chéo bốn bóng như ba bóng rồi nản. Kiểu cơ bản của bốn bóng là mỗi tay tự tung hai quả theo vòng tròn, bóng không đổi tay. Vậy nên mốc Hai bóng chính là nền của mốc Bốn bóng: quay lại luyện tay yếu cho thật vững.",
    steps: [
      "Tay yếu: tung hai bóng một tay, vòng tròn hướng ra ngoài, tới khi được 30 lần bắt.",
      "Tay thuận làm tương tự.",
      "Hai tay cùng tung, ném CÙNG LÚC trước cho dễ nghe nhịp.",
      "Khi đã vững, cho hai tay ném so le nhau.",
      "Ném cao hơn lúc tung ba bóng khoảng một gang tay để có thêm thời gian.",
    ],
  },
];
