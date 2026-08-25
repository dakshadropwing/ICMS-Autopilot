<?php
include("session_making.php");
 include("vendor_payment_action.php");	
 include("../connection.php");
?>
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link href="styles.css" rel="stylesheet" type="text/css" />
<script language="JavaScript" src="calendar_eu.js"></script>
<script language="javascript" src="showcalendar.js"></script>
<link rel="stylesheet" href="calendar.css" />

 <script type="text/javascript">
function venpay(val) {

var a = document.getElementById('nvend');
(val == "other")?  a.style.display = 'block' : a.style.display = 'none';

}
</script>
<script language="javascript" src="invno.js"></script>

 

<style type="text/css">
<!--
.style1 {color: #000000}
-->
</style>
<body onLoad="origin();">

<table width="900" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="center" valign="top"></td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="100%" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Vendor Payment Details</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <form id="form1" name="form1" method="post" action="">
        
        
                       <table width="380" height="240" border="0" cellpadding="0" cellspacing="0">
                         <tr>
                           <td width="111" height="30" align="left" valign="middle" class="formtxt">Vendor Name</td>
                           <td width="141" height="30" align="left" valign="middle"><label>
                           <select name="vname" id="vname" onChange="venpay(this.value)" >
                             <option value="select" selected>-[select]-</option>
                             
                                      <?php
												$qry23="select * from t_pay_venname";
												$sql23=mysql_query($qry23);
												while($rows23=mysql_fetch_array($sql23))
												{
												$name13=$rows23['f_ven_name'];
												$id13=$rows23['f_vid'];
												echo "<option value='$id13'>$name13</option>";												
                                            } ?>
							                   } 
							 ?>
                             <option value="other">-[other]-</option>
                           </select>
                           </label></td>
                           <td width="128" align="left" valign="middle"><label>
                             <input name="nvend" type="text" id="nvend" size="15" style="display:none;" />
                            </label></td>
                         </tr>
                         <tr>
                           <td height="30" align="left" valign="middle" class="formtxt">Invoice No</td>
                           <td height="30" align="left" valign="middle"><label>
                             <input name="inno" type="text" id="inno" size="15" />
                           </label></td>
                           <td height="30" align="left" valign="middle"></td>
                         </tr>
                         <tr>
                           <td height="30" align="left" valign="middle" class="formtxt">Total Amount</td>
                           <td height="30" align="left" valign="middle"><label>
                             <input name="tamount" type="text" id="tamount" size="15" >
                           </label></td>
                           <td height="30" align="left" valign="middle"><label>
                             
                           </label><input name="zonehid" type="hidden" id="zonehid" size="9" value="<?php echo $_POST['pricedet'];?>"></td>
                         </tr>
                         <tr>
                           <td height="30" align="left" valign="middle" class="formtxt">Cheque No                          </td>
                           <td height="30" align="left" valign="middle" ><input name="chno" type="text" id="chno" size="15"></td>
                           <td height="30" align="left" valign="middle" class="formtxt">&nbsp;</td>
                         </tr>
                         <tr>
                           <td height="30" align="left" valign="middle" class="formtxt">Paid Amount</td>
                           <td height="30" align="left" valign="middle" ><input name="paamoun" type="text" id="paamoun" size="15"></td>
                           <td height="30" align="left" valign="middle" class="formtxt">&nbsp;</td>
                         </tr>
                         <tr>
                           <td height="30" align="left" valign="middle" class="formtxt">Paid Date</td>
                           <td height="30" align="left" valign="middle" ><input name="padat" type="text" id="padat" size="15"> <script language="JavaScript" type="text/javascript">                                
                                new tcal ({                                
                                // form name                                
                                'formname': 'form1',                                
                                // input name                                
                                'controlname': 'padat'                                
                                });
							</script></td>
                           <td height="30" align="left" valign="middle" class="formtxt">&nbsp;</td>
                         </tr>
                         <tr>
                           <td height="30" colspan="3" align="center" valign="middle" class="formtxt">
                             <input type="submit" name="payment_sub" id="payment_sub" value="submit"/>                         </td>
                         </tr>
              </table>
            </form>
          </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg"><?php echo $re;?></td>
        <td align="left" valign="top" class="tbdowrit">&nbsp;</td>
      </tr>
    </table></td>
  </tr>
  <tr>
    <td align="center" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="center" valign="top"><?php include("admin_footer.php");?></td>
  </tr>
</table>
</body>
</html>
