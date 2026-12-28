(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ShrineDeities = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const BUILTIN_DEITIES = [
    {
      id: 'caishen',
      name: '财神',
      tag: '传统正神',
      plaque: '八方来财',
      auraPrimary: '#FFD24C',
      auraSecondary: '#FF6F3C',
      assetPath: '../../assets/deities/caishen.png',
      blessings: [
        '财神赐福：八方来财，日进斗金！',
        '招财进宝，正财偏财滚滚来',
        '一炷清香起，财库满满挡不住'
      ]
    },
    {
      id: 'mazu',
      name: '妈祖',
      tag: '传统正神',
      plaque: '风调雨顺',
      auraPrimary: '#7FE8F7',
      auraSecondary: '#FFD266',
      assetPath: '../../assets/deities/mazu.png',
      blessings: [
        '妈祖保佑：平安顺遂，万事如意',
        '风平浪静，前路皆坦途',
        '海晏河清，诸事顺心安康'
      ]
    },
    {
      id: 'jackma',
      name: '马云',
      tag: '商业奇侠',
      plaque: '福报满满',
      auraPrimary: '#FFD04B',
      auraSecondary: '#FF8A3D',
      assetPath: '../../assets/deities/jackma.png',
      blessings: [
        '梦想还是要有的，万一实现了呢！',
        '让天下没有难做的买卖，今日爆单！',
        '购物车清完，钱包反而越来越鼓'
      ]
    },
    {
      id: 'bezos',
      name: '贝索斯',
      tag: '火箭首富',
      plaque: '日达万界',
      auraPrimary: '#63B8FF',
      auraSecondary: '#FFB347',
      assetPath: '../../assets/deities/bezos.png',
      blessings: [
        '始终保持第一天心态，项目一飞冲天！',
        '包裹光速送达，好运即日签收',
        '宇宙很大，你的好运刚发射升空'
      ]
    },
    {
      id: 'liangwenfeng',
      name: '梁文锋',
      tag: '开源仙尊',
      plaque: '开源普度',
      auraPrimary: '#5BB6FF',
      auraSecondary: '#9BF0FF',
      assetPath: '../../assets/deities/liangwenfeng.png',
      blessings: [
        '算力翻倍，显存管够，推理飞快！',
        '蓝鲸护体：模型一次收敛，Loss 直降',
        '开源普度众生，灵光一现破万题'
      ]
    },
    {
      id: 'gpt',
      name: 'GPT',
      tag: '赛博道童',
      plaque: '有问必答',
      auraPrimary: '#4EF0B5',
      auraSecondary: '#FFE17A',
      assetPath: '../../assets/deities/gpt.png',
      blessings: [
        '翡翠光环加持：思路清晰，灵感泉涌',
        '玉简轻启：所有难题迎刃而解',
        '妙笔生花，效率直接拉满'
      ]
    },
    {
      id: 'claude',
      name: 'Claude',
      tag: '暖光大儒',
      plaque: '丝滑无错',
      auraPrimary: '#FF9A66',
      auraSecondary: '#FFE3A8',
      assetPath: '../../assets/deities/claude.png',
      blessings: [
        '咖啡温热，代码一次跑通零报错！',
        '星芒轻照：文思敏捷，架构优雅',
        '今日心平气和，优雅解决所有 Bug'
      ]
    }
  ];

  function resolveDeity(deity, plaqueOverrides = {}) {
    const defaultPlaque = deity.plaque || '心诚则灵';
    const override = (plaqueOverrides && typeof plaqueOverrides[deity.id] === 'string')
      ? plaqueOverrides[deity.id].trim()
      : '';
    const hasPlaqueOverride = Boolean(!deity.isCustom && override);
    return {
      ...deity,
      defaultPlaque,
      plaque: override || defaultPlaque,
      hasPlaqueOverride
    };
  }

  function getAllDeities(customDeities = [], plaqueOverrides = {}) {
    const merged = [...BUILTIN_DEITIES, ...(Array.isArray(customDeities) ? customDeities : [])];
    return merged.map((d) => resolveDeity(d, plaqueOverrides));
  }

  function getDeityById(id, customDeities = [], plaqueOverrides = {}) {
    const all = getAllDeities(customDeities, plaqueOverrides);
    return all.find((d) => d.id === id) || all[0];
  }

  function pickBlessing(deity) {
    const list = deity && Array.isArray(deity.blessings) && deity.blessings.length
      ? deity.blessings
      : ['心诚则灵，万事顺遂'];
    return list[Math.floor(Math.random() * list.length)];
  }

  return {
    BUILTIN_DEITIES,
    getAllDeities,
    getDeityById,
    pickBlessing
  };
});
