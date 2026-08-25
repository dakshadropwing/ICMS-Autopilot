<?php
include('../connection.php');

$uid=$_REQUEST['id'];
 
 $qu="select * from t_cash where f_cash_id='$uid'";
$sq=mysql_query($qu);
$ro=mysql_fetch_array($sq);

 $typ=$ro['f_type'];
 $tot=$ro['f_total_amount'];
 $paid=$ro['f_paid_amount'];
 $bal=$ro['f_balance_amount'];
 
?>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
<title>Uniex</title>
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
</head>

<body>
<table width="600" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="center" valign="top">&nbsp;</td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="100%" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Cash Modify</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD"><form id="form1" name="form1" method="post" action="">
          <br /><table width="56%" height="189" border="0" align="center" cellpadding="3" cellspacing="0">
            <tr>
              <td class="formtxt">Cashing Type</td>
              <td><label>
              <input type="text" readonly="readonly" name="textfield" id="textfield" value="<?php echo $typ;?>" />
              </label></td>
            </tr>
            <tr>
              <td><span class="formtxt">Total Amount</span></td>
              <td><input type="text" name="tamo" id="tamo" value="<?php echo $tot;?>" /></td>
            </tr>
            <tr>
              <td><span class="formtxt">Paid Amount</span></td>
              <td><input type="text" name="pamo" id="pamo"  value="<?php echo $paid;?>"/></td>
            </tr>
            <tr>
              <td><span class="formtxt">Balance Amount</span></td>
              <td><input type="text" name="bamo" id="bamo" value="<?php echo $bal;?>" /></td>
            </tr>
            <tr>
              <td colspan="2" align="center" valign="middle"><input type="submit" name="cashmodify" id="cashmodify" value="Submit" /></td>
            </tr>
          </table>
          <?php echo result1;?><br />
                </form>          <p>&nbsp;</p>
          </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg">&nbsp;</td>
        <td align="left" valign="top" class="tbdowrit">&nbsp;</td>
      </tr>
    </table></td>
  </tr>
  <tr>
    <td align="center" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="center" valign="top">&nbsp;</td>
  </tr>
</table>
</body>
</html>
