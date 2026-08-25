<?php 

include('../connection.php');
include('tracking_action.php');
$ssid=$_GET['id'];
$qu="select * from t_transac_details where f_trans_id='$ssid'";
$sq=mysql_query($qu);
$ro=mysql_fetch_array($sq);

 $ano=$ro['f_awb_no'];
 $indat=$ro['f_indate'];
 $tim=$ro['f_time'];
 $place=$ro['f_location'];
 $sate=$ro['f_tran_status'];
 $sinby=$ro['f_sign_by'];
 
?>
<script language="javascript">
function second()
{

var styp_val=document.getElementById('stp').value; 
document.getElementById('statu').value=styp_val;
}

</script>
<script language="JavaScript" src="calendar_eu.js"></script>
<link rel="stylesheet" href="calendar.css" />
<script language="javascript" src="showcalendar.js"></script>
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />


<body onLoad="second()">
<div align="left">
  <input type="hidden" name="stp" id="stp" value="<?php echo $sate;  ?>" />
</div>
<div align="left"></div>
<table width="600" border="0" align="center" cellpadding="0" cellspacing="0">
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
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Tracking Details</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="top" bgcolor="#F2FAFD"><form id="form1" name="form1" method="post" action="">
          <br/>
          <table width="350" border="0" cellspacing="0" cellpadding="0">
            <tr>
              <td height="30" align="left" valign="middle" class="formtxt">Awb No</td>
              <td><label>
                <input name="ano" type="text" id="ano" size="15" value="<?php echo $ano;?>"  readonly />
              </label></td>
            </tr>
            <tr>
              <td height="30" align="left" valign="middle" class="formtxt">Date</td>
              <td><label>
                <input name="dat" type="text" id="dat" size="15" value="<?php echo $indat;?>" />
                <script language="JavaScript" type="text/javascript">                    
                    new tcal ({                    
                    // form name                    
                    'formname': 'form1',                    
                    // input name                    
                    'controlname': 'dat'                    
                    });          
                                   
                    </script>
              </label></td>
            </tr>
            <tr>
              <td height="30" align="left" valign="middle" class="formtxt">Time</td>
              <td><label>
                <input name="tim" type="text" id="tim" size="15" value="<?php echo $tim;?>" readonly/>
              </label></td>
            </tr>
            <tr>
              <td height="30" align="left" valign="middle" class="formtxt">Location</td>
              <td><label>
                <input name="loca" type="text" id="loca" size="15" value="<?php echo $place;?>" />
              </label></td>
            </tr>
            <tr>
              <td height="30" align="left" valign="middle" class="formtxt">Status</td>
              <td><select name="statu" id="statu">
                <option value="0" selected="selected">-[select]-</option>
                <option value="Alternative Address Needed">Alternative Address Needed</option>
                <option value="Arrived Hub">Arrived Hub</option>
                <option value="Conduct Local Office">Conduct Local Office</option>
                <option value="Customs Cleared">Customs Cleared</option>
                <option value="Delivered">Delivered</option>
                <option value="Delivery Attempted">Delivery Attempted</option>
                <option value="Door Lock">Door Lock</option>
                <option value="In Transmit">In Transmit</option>
                <option value="Misrouted">Misrouted</option>
                <option value="Out For Delivery">Out For Delivery</option>
                <option value="Picked Up">Picked Up</option>
                <option value="Sent To Destination">Sent To Destination</option>
                <option value="Under Customs Clearence">Under Customs Clearence</option>
                <option value="Wrong Address">Wrong Address</option>
                <option value="Delay Beyand Control">Delay Beyand Control</option>
                <option value="Clerance Delay">Clerance Delay</option>
                <option value="Forwarding Delay">Forwarding Delay</option>
                <option value="Insufficient Address">Insufficient Address</option>
                <option value="Held For Payment">Held For Payment</option>
                <option value="Received After Cut Off">Received After Cut Off</option>
              </select></td>
            </tr>
            <tr>
              <td height="30" align="left" valign="middle" class="formtxt">Signed By</td>
              <td><label>
                <input name="signed" type="text" id="signed" size="15" value="<?php echo $sinby;?>"/>
              </label></td>
            </tr>
            <tr>
              <td height="30" colspan="2" align="center" valign="top"><label>
                <input type="submit" name="modify_tracking" id="modify_tracking" value="Submit" />
              </label></td>
              </tr>
            <tr>
              <td height="30" colspan="2" align="center" valign="top"><?php echo $result2;?></td>
            </tr>
          </table>
                </form>        </td>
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
    <td align="center" valign="top"></td>
  </tr>
</table>
</body>
</html>
